package at.htl.admin;

import at.htl.admin.AdminDto.*;
import at.htl.dashboard.DashboardRange;
import at.htl.dashboard.RangeBuckets;
import at.htl.history.AttendanceEventType;
import at.htl.moderation.ModerationService;
import at.htl.party.Party;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import org.hibernate.Session;
import org.owasp.encoder.Encode;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Read-only platform statistics, rankings and search for admins. Every query binds its values as parameters.
 * Admin accounts never have a PartyHub user row, so they are never counted or listed.
 */
@ApplicationScoped
public class AdminService {

    /** Accepted follow, see {@code follow_status}. */
    static final long ACCEPTED_FOLLOW = 2L;
    static final int HOSTED_PARTIES_IN_DETAIL = 50;

    @Inject
    EntityManager em;

    // ---------- overview ----------

    /** The whole overview tab from one database snapshot, so its figures always agree with each other. */
    @Transactional
    public Dashboard dashboard(DashboardRange range, LocalDateTime now, int limit) {
        useOneSnapshot();
        return new Dashboard(overview(range, now), topHosts(range, now, limit), topParties(range, now, limit), mostFollowed(limit));
    }

    /** PostgreSQL takes a new snapshot per statement by default. Must be the first statement of the transaction. */
    private void useOneSnapshot() {
        em.unwrap(Session.class).doWork(connection -> {
            if ("PostgreSQL".equals(connection.getMetaData().getDatabaseProductName())) {
                try (var statement = connection.createStatement()) {
                    statement.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
                }
            }
        });
    }

    /**
     * Ranges include the whole current day. Times are local wall-clock times: in the hour that repeats when daylight
     * saving ends, "until now" would leave out entries from its first pass.
     */
    private static LocalDateTime end(LocalDateTime now) {
        return now.toLocalDate().plusDays(1).atStartOfDay();
    }

    public Overview overview(DashboardRange range, LocalDateTime now) {
        LocalDateTime from = range.start(now);

        List<LocalDateTime> created = em.createQuery(
                        "SELECT p.created_at FROM Party p WHERE p.created_at >= :from AND p.created_at < :to",
                        LocalDateTime.class)
                .setParameter("from", from).setParameter("to", end(now))
                .getResultList();

        record Join(long partyId, long userId, LocalDateTime occurredAt) {}
        List<Join> joins = RangeBuckets.firstPerKey(em.createQuery(
                                "SELECT e.party.id, e.user.id, e.occurredAt FROM AttendanceEvent e "
                                        + "WHERE e.type = :type AND e.occurredAt >= :from AND e.occurredAt < :to",
                                Object[].class)
                        .setParameter("type", AttendanceEventType.JOINED)
                        .setParameter("from", from).setParameter("to", end(now))
                        .getResultList().stream()
                        .map(r -> new Join((Long) r[0], (Long) r[1], (LocalDateTime) r[2]))
                        .toList(),
                j -> j.partyId() + ":" + j.userId(), Join::occurredAt);

        RangeBuckets buckets = RangeBuckets.of(range, from.toLocalDate(), now.toLocalDate());
        long[] partiesPerBucket = new long[buckets.size()];
        long[] joinsPerBucket = new long[buckets.size()];
        created.forEach(at -> {
            int i = buckets.index(at.toLocalDate());
            if (i >= 0) partiesPerBucket[i]++;
        });
        joins.forEach(j -> {
            int i = buckets.index(j.occurredAt().toLocalDate());
            if (i >= 0) joinsPerBucket[i]++;
        });
        List<SeriesPoint> series = new ArrayList<>(buckets.size());
        for (int i = 0; i < buckets.size(); i++) {
            series.add(new SeriesPoint(buckets.start(i), partiesPerBucket[i], joinsPerBucket[i]));
        }

        return new Overview(range.key(), from, now, totals(now), created.size(), joins.size(), buckets.bucket(), series);
    }

    private Totals totals(LocalDateTime now) {
        long users = count("SELECT COUNT(u) FROM User u");
        long privateParties = count("SELECT COUNT(p) FROM Party p WHERE UPPER(p.visibility) = 'PRIVATE'");
        long parties = count("SELECT COUNT(p) FROM Party p");
        long joins = count("SELECT COUNT(u) FROM Party p JOIN p.users u");
        // Same rule as the moderation: without an end time a party is over some hours after its start.
        Object[] active = em.createQuery("SELECT COUNT(DISTINCT u.id), COUNT(u.id) FROM Party p JOIN p.users u "
                        + "WHERE p.time_end > :now OR (p.time_end IS NULL AND p.time_start > :assumedEnd)", Object[].class)
                .setParameter("now", now)
                .setParameter("assumedEnd", now.minusHours(ModerationService.ASSUMED_PARTY_HOURS))
                .getSingleResult();
        // Waiting for the team's answer: the same count as the Tickets tab badge (in-progress tickets have an admin).
        long waitingTickets = em.createQuery("SELECT COUNT(t) FROM SupportTicket t WHERE t.status = :open", Long.class)
                .setParameter("open", at.htl.support.TicketStatus.OPEN)
                .getSingleResult();
        return new Totals(users, parties, parties - privateParties, privateParties, joins,
                ((Number) active[0]).longValue(), ((Number) active[1]).longValue(), waitingTickets);
    }

    private long count(String jpql) {
        return em.createQuery(jpql, Long.class).getSingleResult();
    }

    // ---------- rankings ----------

    public List<HostRank> topHosts(DashboardRange range, LocalDateTime now, int limit) {
        return em.createQuery(
                        "SELECT u.id, u.distinctName, u.displayName, COUNT(p) AS parties FROM Party p JOIN p.host_user u "
                                + "WHERE p.created_at >= :from AND p.created_at < :to "
                                + "GROUP BY u.id, u.distinctName, u.displayName "
                                + "ORDER BY parties DESC, u.distinctName ASC, u.id ASC",
                        Object[].class)
                .setParameter("from", range.start(now)).setParameter("to", end(now))
                .setMaxResults(limit)
                .getResultList().stream()
                .map(r -> new HostRank(userRef(r[0], r[1], r[2]), ((Number) r[3]).longValue()))
                .toList();
    }

    /** Most joined guests first, then most favorites, then the more recently created party. Includes parties without a host. */
    public List<PartyRank> topParties(DashboardRange range, LocalDateTime now, int limit) {
        return em.createQuery(
                        "SELECT p.id, p.title, p.visibility, h.distinctName, p.time_start, "
                                + "SIZE(p.users) AS guests, "
                                + "(SELECT COUNT(f) FROM Favorite f WHERE f.party = p) AS favorites, p.created_at AS created "
                                + "FROM Party p LEFT JOIN p.host_user h WHERE p.created_at >= :from AND p.created_at < :to "
                                + "ORDER BY guests DESC, favorites DESC, created DESC, p.id DESC",
                        Object[].class)
                .setParameter("from", range.start(now)).setParameter("to", end(now))
                .setMaxResults(limit)
                .getResultList().stream()
                .map(r -> new PartyRank((Long) r[0], enc(r[1]), (String) r[2], enc(r[3]), (LocalDateTime) r[4],
                        ((Number) r[5]).longValue(), ((Number) r[6]).longValue()))
                .toList();
    }

    /** Current accepted followers; not bound to a time range. */
    public List<FollowedRank> mostFollowed(int limit) {
        return em.createQuery(
                        "SELECT u.id, u.distinctName, u.displayName, COUNT(f) AS followers FROM Follow f, User u "
                                + "WHERE u.id = f.user2_id AND f.status.status_id = :accepted "
                                + "GROUP BY u.id, u.distinctName, u.displayName "
                                + "ORDER BY followers DESC, u.distinctName ASC, u.id ASC",
                        Object[].class)
                .setParameter("accepted", ACCEPTED_FOLLOW)
                .setMaxResults(limit)
                .getResultList().stream()
                .map(r -> new FollowedRank(userRef(r[0], r[1], r[2]), ((Number) r[3]).longValue()))
                .toList();
    }

    // ---------- search ----------

    /** Includes private accounts; blocks between users do not hide anyone from admins. */
    public Page<UserSummary> searchUsers(String query, int page, int size) {
        String where = " WHERE LOWER(u.distinctName) LIKE :q ESCAPE '\\' OR LOWER(u.displayName) LIKE :q ESCAPE '\\' "
                + "OR LOWER(u.username) LIKE :q ESCAPE '\\'";
        String pattern = likePattern(query);
        long total = em.createQuery("SELECT COUNT(u) FROM User u" + where, Long.class)
                .setParameter("q", pattern).getSingleResult();
        List<UserSummary> items = em.createQuery("SELECT u FROM User u" + where + " ORDER BY u.distinctName, u.id",
                        User.class)
                .setParameter("q", pattern)
                .setFirstResult(page * size).setMaxResults(size)
                .getResultList().stream()
                .map(u -> new UserSummary(u.getId(), enc(u.getDistinctName()), enc(u.getDisplayName()), u.isPrivateAccount()))
                .toList();
        return new Page<>(page, size, total, items);
    }

    /** Includes private parties. */
    public Page<PartySummary> searchParties(String query, int page, int size) {
        String where = " WHERE LOWER(p.title) LIKE :q ESCAPE '\\'";
        String pattern = likePattern(query);
        long total = em.createQuery("SELECT COUNT(p) FROM Party p" + where, Long.class)
                .setParameter("q", pattern).getSingleResult();
        List<PartySummary> items = em.createQuery(
                        "SELECT p FROM Party p" + where + " ORDER BY p.time_start DESC, p.id DESC", Party.class)
                .setParameter("q", pattern)
                .setFirstResult(page * size).setMaxResults(size)
                .getResultList().stream()
                .map(AdminService::partySummary)
                .toList();
        return new Page<>(page, size, total, items);
    }

    /** Case-insensitive substring pattern; {@code %}, {@code _} and {@code \} in the query match literally. */
    static String likePattern(String query) {
        String trimmed = query == null ? "" : query.trim().toLowerCase();
        return "%" + trimmed.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
    }

    // ---------- details ----------

    public Optional<UserDetail> user(long id) {
        User user = em.find(User.class, id);
        if (user == null) {
            return Optional.empty();
        }
        long hosted = countFor("SELECT COUNT(p) FROM Party p WHERE p.host_user.id = :id", id);
        long joined = countFor("SELECT COUNT(p) FROM Party p JOIN p.users u WHERE u.id = :id", id);
        long followers = em.createQuery(
                        "SELECT COUNT(f) FROM Follow f WHERE f.user2_id = :id AND f.status.status_id = :accepted", Long.class)
                .setParameter("id", id).setParameter("accepted", ACCEPTED_FOLLOW).getSingleResult();
        long following = em.createQuery(
                        "SELECT COUNT(f) FROM Follow f WHERE f.user1_id = :id AND f.status.status_id = :accepted", Long.class)
                .setParameter("id", id).setParameter("accepted", ACCEPTED_FOLLOW).getSingleResult();
        List<PartySummary> hostedParties = em.createQuery(
                        "SELECT p FROM Party p WHERE p.host_user.id = :id ORDER BY p.time_start DESC, p.id DESC", Party.class)
                .setParameter("id", id)
                .setMaxResults(HOSTED_PARTIES_IN_DETAIL)
                .getResultList().stream()
                .map(AdminService::partySummary)
                .toList();
        return Optional.of(new UserDetail(user.getId(), enc(user.getDistinctName()), enc(user.getDisplayName()),
                enc(user.getEmail()), user.isPrivateAccount(), hosted, joined, followers, following, hostedParties));
    }

    public Optional<PartyDetail> party(long id) {
        Party party = em.find(Party.class, id);
        if (party == null) {
            return Optional.empty();
        }
        long guests = countFor("SELECT COUNT(u) FROM Party p JOIN p.users u WHERE p.id = :id", id);
        long favorites = countFor("SELECT COUNT(f) FROM Favorite f WHERE f.party.id = :id", id);
        User host = party.getHost_user();
        UserRef hostRef = host == null ? null : userRef(host.getId(), host.getDistinctName(), host.getDisplayName());
        return Optional.of(new PartyDetail(party.getId(), enc(party.getTitle()), party.getVisibility(), hostRef,
                party.getTime_start(), party.getTime_end(), party.getCreated_at(), party.getMax_people(),
                guests, favorites));
    }

    private long countFor(String jpql, long id) {
        return em.createQuery(jpql, Long.class).setParameter("id", id).getSingleResult();
    }

    // ---------- mapping ----------

    private static PartySummary partySummary(Party p) {
        String hostHandle = p.getHost_user() == null ? null : p.getHost_user().getDistinctName();
        return new PartySummary(p.getId(), enc(p.getTitle()), p.getVisibility(), enc(hostHandle), p.getTime_start());
    }

    private static UserRef userRef(Object id, Object handle, Object displayName) {
        return new UserRef(((Number) id).longValue(), enc(handle), enc(displayName));
    }

    private static String enc(Object value) {
        return value == null ? null : Encode.forHtml(value.toString());
    }
}
