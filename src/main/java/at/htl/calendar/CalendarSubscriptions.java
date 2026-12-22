package at.htl.calendar;

import at.htl.moderation.SuspensionRepository;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Base64;
import java.util.HexFormat;
import java.util.Optional;
import java.util.regex.Pattern;

@ApplicationScoped
class CalendarSubscriptions {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Pattern TOKEN_FORMAT = Pattern.compile("[A-Za-z0-9_-]{43}");

    @Inject EntityManager em;

    @ConfigProperty(name = "partyhub.web.url")
    URI webUrl;

    @ConfigProperty(name = "partyhub.calendar.time-zone", defaultValue = "Europe/Vienna")
    ZoneId timeZone;

    boolean active(long userId) {
        return em.find(CalendarSubscription.class, userId) != null;
    }

    @Transactional
    URI replace(long userId) {
        // The user row serializes replacement and revocation even before the first link exists.
        em.find(User.class, userId, LockModeType.PESSIMISTIC_WRITE);
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        CalendarSubscription subscription = em.find(CalendarSubscription.class, userId);
        if (subscription == null) {
            subscription = new CalendarSubscription();
            subscription.userId = userId;
            subscription.tokenHash = hash(token);
            em.persist(subscription);
        } else {
            subscription.tokenHash = hash(token);
        }
        return webUrl.resolve("/api/calendar/feed/" + token + ".ics");
    }

    @Transactional
    void revoke(long userId) {
        em.find(User.class, userId, LockModeType.PESSIMISTIC_WRITE);
        CalendarSubscription subscription = em.find(CalendarSubscription.class, userId);
        if (subscription != null) em.remove(subscription);
    }

    @Transactional
    Optional<String> feed(String token) {
        if (!TOKEN_FORMAT.matcher(token).matches()) return Optional.empty();
        return em.createQuery("""
                SELECT s.userId FROM CalendarSubscription s WHERE s.tokenHash = :hash
                """, Long.class).setParameter("hash", hash(token)).getResultList().stream().findFirst()
                .map(this::renderFeed);
    }

    private String renderFeed(long userId) {
        // Use the current membership and privacy state, and select only calendar fields.
        var events = em.createQuery("""
                SELECT new at.htl.calendar.CalendarEntry(p.id, p.title, p.time_start, p.time_end,
                       p.created_at, p.updatedAt, l.address)
                FROM Party p LEFT JOIN p.location l
                WHERE p.time_start IS NOT NULL
                  AND (p.host_user.id = :userId OR EXISTS (
                      SELECT guest.id FROM Party joined JOIN joined.users guest
                      WHERE joined.id = p.id AND guest.id = :userId))
                  AND NOT EXISTS (SELECT b FROM UserBlock b
                      WHERE (b.blockerId = :userId AND b.blockedId = p.host_user.id)
                         OR (b.blockedId = :userId AND b.blockerId = p.host_user.id))
                  AND (p.host_user.id = :userId OR %s)
                ORDER BY p.time_start, p.id
                """.formatted(SuspensionRepository.HOST_NOT_SUSPENDED), CalendarEntry.class)
                .setParameter("userId", userId)
                // A suspended host's parties are hidden from everyone else until the suspension ends.
                .setParameter("suspensionNow", LocalDateTime.now())
                .getResultList();
        return ICalendar.render(events, webUrl, timeZone);
    }

    private static String hash(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.US_ASCII)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
