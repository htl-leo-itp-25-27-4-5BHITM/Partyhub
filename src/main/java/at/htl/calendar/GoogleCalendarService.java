package at.htl.calendar;

import at.htl.party.Party;
import at.htl.user.User;
import com.fasterxml.jackson.databind.JsonNode;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;
import org.owasp.encoder.Encode;

import java.io.IOException;
import java.net.URI;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

@ApplicationScoped
public class GoogleCalendarService {
    static final int STATE_SECONDS = 600;
    private static final Logger LOG = Logger.getLogger(GoogleCalendarService.class);

    @Inject GoogleCalendarConfig config;
    @Inject GoogleCalendarProvider provider;
    @Inject EntityManager em;

    @ConfigProperty(name = "partyhub.web.url")
    URI webUrl;

    @Transactional
    boolean connected(long userId) {
        CalendarConnection connection = em.find(CalendarConnection.class, userId);
        return connection != null && connection.refreshToken != null;
    }

    @Transactional
    String begin(long userId, String verifier) {
        // Serialize creation of the connection row for first-time attempts.
        em.find(User.class, userId, LockModeType.PESSIMISTIC_WRITE);
        CalendarConnection connection = em.find(CalendarConnection.class, userId, LockModeType.PESSIMISTIC_WRITE);
        if (connection == null) {
            connection = new CalendarConnection();
            connection.userId = userId;
            em.persist(connection);
        }
        if (connection.refreshToken != null) return null;

        String state = CalendarSecrets.randomValue();
        connection.pendingHash = binding(state, verifier);
        connection.pendingUntil = Instant.now().plusSeconds(STATE_SECONDS);
        return provider.authorizationUrl(state, verifier);
    }

    @Transactional
    boolean complete(long userId, String state, String verifier, String code) {
        CalendarConnection connection = em.find(CalendarConnection.class, userId, LockModeType.PESSIMISTIC_WRITE);
        if (connection == null || connection.pendingHash == null ||
                !connection.pendingUntil.isAfter(Instant.now()) ||
                !connection.pendingHash.equals(binding(state, verifier))) {
            return false;
        }

        connection.clearPending();
        if (code == null || code.isBlank()) return false;
        try {
            String token = provider.exchange(code, verifier);
            if (!storeToken(connection, token)) return false;
            connection.generation = CalendarSecrets.randomValue();
            return true;
        } catch (GoogleCalendarProvider.Rejected | IOException ignored) {
            return false;
        } catch (InterruptedException ignored) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static String binding(String state, String verifier) {
        return CalendarSecrets.challenge(state + "." + verifier);
    }

    @Transactional
    void disconnect(long userId) {
        CalendarConnection connection = em.find(CalendarConnection.class, userId, LockModeType.PESSIMISTIC_WRITE);
        if (connection == null) return;
        connection.clearGrant();
        connection.clearPending();
    }

    @Transactional(Transactional.TxType.MANDATORY)
    public void enqueueJoin(long userId, long partyId) {
        if (!config.enabled()) return;
        CalendarConnection connection = em.find(CalendarConnection.class, userId);
        if (connection == null || connection.generation == null) return;

        CalendarDelivery delivery = new CalendarDelivery();
        delivery.userId = userId;
        delivery.partyId = partyId;
        delivery.generation = connection.generation;
        delivery.nextAttempt = Instant.now();
        em.persist(delivery);
    }

    @Transactional
    List<Long> due() {
        return em.createQuery("""
                SELECT d.id FROM CalendarDelivery d WHERE d.nextAttempt <= :now ORDER BY d.nextAttempt, d.id
                """, Long.class)
                .setParameter("now", Instant.now())
                .setMaxResults(25)
                .getResultList();
    }

    @Transactional
    void deliver(long id) {
        CalendarDelivery delivery = em.find(CalendarDelivery.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (delivery == null || delivery.nextAttempt.isAfter(Instant.now())) return;

        CalendarConnection connection = em.find(CalendarConnection.class, delivery.userId, LockModeType.PESSIMISTIC_WRITE);
        if (connection == null || !Objects.equals(delivery.generation, connection.generation)) {
            em.remove(delivery);
            return;
        }

        Party party = em.find(Party.class, delivery.partyId);
        if (party == null || party.getTime_start() == null || party.isPast() ||
                party.getUsers().stream().noneMatch(user -> Objects.equals(user.getId(), delivery.userId))) {
            em.remove(delivery);
            return;
        }

        try {
            String refreshToken = CalendarSecrets.decrypt(provider.encryptionKey(), connection.userId, connection.refreshToken);
            JsonNode tokens = provider.refresh(refreshToken);
            String replacement = tokens.path("refresh_token").asText();
            if (!replacement.isBlank() && !storeToken(connection, replacement)) {
                connection.clearGrant();
                em.remove(delivery);
                return;
            }
            provider.insert(tokens.path("access_token").asText(), event(party, delivery.userId));
            em.remove(delivery);
        } catch (GoogleCalendarProvider.Rejected e) {
            if (e.invalidGrant) connection.clearGrant();
            if (e.retryable) retry(delivery);
            else discard(delivery);
        } catch (IOException e) {
            retry(delivery);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            retry(delivery);
        } catch (IllegalArgumentException | IllegalStateException e) {
            discard(delivery);
        }
    }

    private boolean storeToken(CalendarConnection connection, String token) {
        String encrypted = CalendarSecrets.encrypt(provider.encryptionKey(), connection.userId, token);
        if (encrypted.length() > 4096) return false;
        connection.refreshToken = encrypted;
        return true;
    }

    private Map<String, Object> event(Party party, long userId) {
        // Google accepts lowercase base32hex IDs. A hex digest is a valid subset.
        String id = HexFormat.of().formatHex(CalendarSecrets.sha256(
                "partyhub:" + provider.redirectUri().getAuthority() + ":" +
                        config.clientId().orElseThrow() + ":" + userId + ":" + party.getId()));
        ZonedDateTime start = party.getTime_start().atZone(provider.timeZone());
        ZonedDateTime end = party.getTime_end() == null ? start.plusHours(1) : party.getTime_end().atZone(provider.timeZone());
        if (!end.isAfter(start)) end = start.plusHours(1);
        Map<String, Object> event = new LinkedHashMap<>();
        event.put("id", id);
        event.put("summary", party.getTitle());
        String partyUrl = webUrl.resolve("/advancedPartyInfos/advancedPartyInfos.html?id=" + party.getId())
                .toASCIIString();
        event.put("description", "<a href=\"" + Encode.forHtmlAttribute(partyUrl) + "\">Open in PartyHub</a>");
        event.put("source", Map.of("title", "PartyHub", "url", partyUrl));
        event.put("start", eventTime(start));
        event.put("end", eventTime(end));
        if (party.getLocation() != null && party.getLocation().getAddress() != null) {
            event.put("location", party.getLocation().getAddress());
        }
        return event;
    }

    private Map<String, String> eventTime(ZonedDateTime time) {
        return Map.of("dateTime", time.format(DateTimeFormatter.ISO_OFFSET_DATE_TIME),
                "timeZone", provider.timeZone().getId());
    }

    private void retry(CalendarDelivery delivery) {
        delivery.attempts++;
        if (delivery.attempts >= 6) {
            discard(delivery);
        } else {
            delivery.nextAttempt = Instant.now().plusSeconds(15L << (delivery.attempts - 1));
        }
    }

    private void discard(CalendarDelivery delivery) {
        LOG.warnf("Google Calendar delivery %d could not be completed", delivery.id);
        em.remove(delivery);
    }
}
