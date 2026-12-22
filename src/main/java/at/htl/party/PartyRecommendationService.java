package at.htl.party;

import at.htl.moderation.SuspensionRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;

import java.time.LocalDateTime;
import java.util.*;

@ApplicationScoped
public class PartyRecommendationService {
    @Inject EntityManager em;
    @Inject PartyRepository parties;
    @Inject PartySocialService social;

    public List<Party> recommendForEmail(Long viewerId, LocalDateTime now, Set<Long> sentPartyIds) {
        List<Party> candidates = parties.emailRecommendationCandidates(viewerId, now, sentPartyIds);
        social.enrichVisibleParties(candidates, viewerId, false);
        return rank(candidates, viewerId, null, null).stream()
                .filter(party -> !"discover".equals(party.getRecommendationReason()))
                .limit(5)
                .toList();
    }

    /** Only pass eligible parties with social summaries for this authenticated viewer. */
    public List<Party> rank(List<Party> candidates, Long viewerId, Double latitude, Double longitude) {
        if (candidates.isEmpty()) return List.of();

        Set<Long> followed = new HashSet<>(em.createQuery("""
                SELECT f.user2_id FROM Follow f
                WHERE f.user1_id = :viewer AND f.status.status_id = 2
                """, Long.class).setParameter("viewer", viewerId).getResultList());
        Preferences preferences = new Preferences(followed);
        // A saved party may have become private or had its invitation revoked.
        List<Object[]> history = em.createQuery("""
                SELECT p.id, p.theme, p.host_user.id FROM Party p
                WHERE (EXISTS (SELECT u.id FROM p.users u WHERE u.id = :viewer)
                    OR (EXISTS (SELECT f.id FROM Favorite f WHERE f.user.id = :viewer AND f.party = p)
                        AND (p.visibility = 'PUBLIC' OR p.host_user.id = :viewer
                            OR EXISTS (SELECT i.id FROM p.invitations i
                                WHERE i.recipient.id = :viewer AND i.status = 'PENDING'))))
                AND NOT EXISTS (SELECT b FROM UserBlock b
                    WHERE (b.blockerId = :viewer AND b.blockedId = p.host_user.id)
                    OR (b.blockedId = :viewer AND b.blockerId = p.host_user.id))
                """ + " AND " + SuspensionRepository.HOST_NOT_SUSPENDED, Object[].class)
                .setParameter("viewer", viewerId)
                .setParameter("suspensionNow", LocalDateTime.now())
                .getResultList();
        for (Object[] row : history) {
            preferences.add((Long) row[0], (String) row[1], (Long) row[2]);
        }

        Map<Long, Long> attendance = new HashMap<>();
        em.createQuery("""
                SELECT p.id, COUNT(u.id) FROM Party p JOIN p.users u
                WHERE p.id IN :ids GROUP BY p.id
                """, Object[].class)
                .setParameter("ids", candidates.stream().map(Party::getId).toList())
                .getResultList().forEach(row -> attendance.put((Long) row[0], (Long) row[1]));
        return order(candidates, preferences, attendance, latitude, longitude);
    }

    private static String normalize(String theme) {
        return theme == null ? "" : theme.strip().toLowerCase(Locale.ROOT);
    }

    static final class Preferences {
        private final Set<Long> followed;
        private final Set<Long> history = new HashSet<>();
        private final Map<String, Integer> themes = new HashMap<>();
        private final Map<Long, Integer> hosts = new HashMap<>();

        Preferences(Set<Long> followed) {
            this.followed = followed;
        }

        void add(Long id, String theme, Long host) {
            if (!history.add(id)) return;
            String key = normalize(theme);
            if (!key.isEmpty()) themes.merge(key, 1, Integer::sum);
            hosts.merge(host, 1, Integer::sum);
        }

        // A saved candidate needs another party as evidence of affinity.
        boolean matchesTheme(Party party) {
            return themes.getOrDefault(normalize(party.getTheme()), 0) > (history.contains(party.getId()) ? 1 : 0);
        }

        boolean matchesHost(Party party) {
            Long host = party.getHost_user().getId();
            return followed.contains(host) || hosts.getOrDefault(host, 0) > (history.contains(party.getId()) ? 1 : 0);
        }
    }

    private static final double REPEAT_HOST_PENALTY = 3;
    private record Match(Party party, double score) {}
    private static final Comparator<Match> BEST_FIRST = Comparator.comparingDouble(Match::score).reversed()
            .thenComparing(m -> m.party().getTime_start(), Comparator.nullsLast(Comparator.naturalOrder()))
            .thenComparing(m -> m.party().getId());

    static List<Party> order(List<Party> candidates, Preferences preferences,
                             Map<Long, Long> attendance, Double latitude, Double longitude) {
        List<Match> matches = new ArrayList<>();
        for (Party party : candidates) {
            int friends = party.getDiscoverySocial().friendCount();
            boolean theme = preferences.matchesTheme(party);
            boolean host = preferences.matchesHost(party);
            long joined = attendance.getOrDefault(party.getId(), 0L);
            double distance = Double.POSITIVE_INFINITY;
            if (latitude != null && longitude != null && party.getLocation() != null) {
                distance = PartyRepository.calculateDistance(latitude, longitude,
                        party.getLocation().getLatitude(), party.getLocation().getLongitude());
            }
            double social = 10 * Math.min(friends, 3);
            double proximity = 20 * Math.max(0, 1 - distance / 50);
            double popularity = Math.min(joined, 20) / 2.0;
            double themePoints = theme ? 25 : 0;
            double hostPoints = host ? 10 : 0;
            double score = social + themePoints + proximity + hostPoints + popularity + (!theme && !host ? 5 : 0);

            // Explain the strongest concrete signal. Keep weak proximity and low turnout out of captions.
            double nearby = distance <= 20 ? proximity : 0;
            double popular = joined >= 5 ? popularity : 0;
            double strongest = Math.max(Math.max(social, themePoints), Math.max(nearby, Math.max(hostPoints, popular)));
            String reason;
            if (strongest == 0) reason = "discover";
            else if (strongest == social) reason = "friends";
            else if (strongest == themePoints) reason = "theme";
            else if (strongest == nearby) reason = "nearby";
            else if (strongest == hostPoints) reason = "host";
            else reason = "popular";
            party.setRecommendationReason(reason);
            matches.add(new Match(party, score));
        }

        // Rank within each host first, then apply a progressively larger deduction to their later parties.
        matches.sort(BEST_FIRST);
        Map<Long, Integer> occurrences = new HashMap<>();
        matches.replaceAll(match -> {
            Long host = match.party().getHost_user().getId();
            int repeats = occurrences.merge(host, 1, Integer::sum) - 1;
            return new Match(match.party(), match.score() - repeats * REPEAT_HOST_PENALTY);
        });
        return matches.stream().sorted(BEST_FIRST).map(Match::party).toList();
    }
}
