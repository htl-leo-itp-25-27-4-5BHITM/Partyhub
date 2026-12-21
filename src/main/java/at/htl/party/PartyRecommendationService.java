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

    /** Only pass eligible parties with social summaries for this authenticated viewer. */
    public List<Party> rank(List<Party> candidates, Long viewerId, Double latitude, Double longitude) {
        if (candidates.isEmpty()) return List.of();

        Set<Long> hosts = new HashSet<>(em.createQuery("""
                SELECT f.user2_id FROM Follow f
                WHERE f.user1_id = :viewer AND f.status.status_id = 2
                """, Long.class).setParameter("viewer", viewerId).getResultList());
        Set<String> themes = new HashSet<>();
        // A saved party may have become private or had its invitation revoked.
        List<Object[]> history = em.createQuery("""
                SELECT DISTINCT p.theme, p.host_user.id FROM Party p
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
            String theme = normalize((String) row[0]);
            if (!theme.isEmpty()) themes.add(theme);
            hosts.add((Long) row[1]);
        }

        Map<Long, Long> attendance = new HashMap<>();
        em.createQuery("""
                SELECT p.id, COUNT(u.id) FROM Party p JOIN p.users u
                WHERE p.id IN :ids GROUP BY p.id
                """, Object[].class)
                .setParameter("ids", candidates.stream().map(Party::getId).toList())
                .getResultList().forEach(row -> attendance.put((Long) row[0], (Long) row[1]));
        return order(candidates, themes, hosts, attendance, latitude, longitude);
    }

    private static String normalize(String theme) {
        return theme == null ? "" : theme.strip().toLowerCase(Locale.ROOT);
    }

    private record Match(Party party, double score) {}

    static List<Party> order(List<Party> candidates, Set<String> themes, Set<Long> hosts,
                             Map<Long, Long> attendance, Double latitude, Double longitude) {
        List<Match> matches = new ArrayList<>();
        for (Party party : candidates) {
            int friends = party.getDiscoverySocial().friendCount();
            boolean theme = themes.contains(normalize(party.getTheme()));
            boolean host = hosts.contains(party.getHost_user().getId());
            long joined = attendance.getOrDefault(party.getId(), 0L);
            double distance = Double.POSITIVE_INFINITY;
            if (latitude != null && longitude != null && party.getLocation() != null) {
                distance = PartyRepository.calculateDistance(latitude, longitude,
                        party.getLocation().getLatitude(), party.getLocation().getLongitude());
            }
            double social = 10 * Math.min(friends, 3);
            double proximity = 20 * Math.max(0, 1 - distance / 50);
            double popularity = Math.min(joined, 20) / 2.0;
            boolean discovery = !theme && !host;
            double score = social + (theme ? 25 : 0) + proximity + (host ? 10 : 0)
                    + popularity + (discovery ? 5 : 0);
            String reason;
            if (friends > 0) reason = "friends";
            else if (theme) reason = "theme";
            else if (distance <= 20) reason = "nearby";
            else if (host) reason = "host";
            else if (joined >= 5) reason = "popular";
            else reason = "discover";
            party.setRecommendationReason(reason);
            matches.add(new Match(party, score));
        }
        matches.sort(Comparator.comparingDouble(Match::score).reversed()
                .thenComparing(m -> m.party().getTime_start(), Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(m -> m.party().getId()));

        // Give each host one slot per round, preserving score order within each round.
        Map<Long, Integer> occurrences = new HashMap<>();
        List<List<Party>> rounds = new ArrayList<>();
        for (Match match : matches) {
            Party party = match.party();
            int round = occurrences.merge(party.getHost_user().getId(), 1, Integer::sum);
            if (round > rounds.size()) rounds.add(new ArrayList<>());
            rounds.get(round - 1).add(party);
        }
        return rounds.stream().flatMap(List::stream).toList();
    }
}
