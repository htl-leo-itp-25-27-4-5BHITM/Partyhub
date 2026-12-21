package at.htl.notification;

import at.htl.moderation.SuspensionRepository;
import at.htl.notificationsettings.UserNotificationSettings;
import at.htl.party.Party;
import at.htl.party.PartyRecommendationService;
import io.quarkus.mailer.Mailer;
import io.quarkus.scheduler.Scheduled;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.net.URI;
import java.time.LocalDateTime;
import java.util.UUID;

@ApplicationScoped
public class PartyEmailDigestService {
    @Inject EntityManager em;
    @Inject Mailer mailer;
    @Inject RecommendationEmail email;
    @Inject PartyRecommendationService recommendations;
    @Inject SuspensionRepository suspensions;
    @Inject Logger logger;

    @ConfigProperty(name = "partyhub.notifications.email.enabled", defaultValue = "true")
    boolean emailEnabled;

    @ConfigProperty(name = "partyhub.web.url")
    URI webUrl;

    @Scheduled(cron = "0 0 10 ? * THU", timeZone = "Europe/Vienna",
            concurrentExecution = Scheduled.ConcurrentExecution.SKIP)
    void sendWeeklyDigest() {
        if (!emailEnabled) return;
        var recipients = em.createQuery("""
                SELECT s.id FROM UserNotificationSettings s
                WHERE s.allEnabled = true AND s.emailEnabled = true AND s.recommendedParties = true
                  AND s.user.email IS NOT NULL ORDER BY s.id
                """, Long.class).getResultList();
        for (Long id : recipients) {
            try {
                deliver(id, LocalDateTime.now());
            } catch (RuntimeException e) {
                // Mail transport errors can include the recipient or message. Keep them out of logs.
                logger.warnf("Recommendation delivery failed for user %d (%s)", id, e.getClass().getSimpleName());
            }
        }
    }

    // Serialize competing scheduler instances and recheck consent immediately before selection.
    @Transactional(Transactional.TxType.REQUIRES_NEW)
    void deliver(Long id, LocalDateTime now) {
        var settings = em.find(UserNotificationSettings.class, id, LockModeType.PESSIMISTIC_WRITE);
        if (settings == null || !settings.isAllEnabled() || !settings.isEmailEnabled()
                || !settings.isRecommendedParties() || suspensions.isSuspended(id)) return;
        var last = settings.getLastRecommendationDate();
        if (last != null && last.plusWeeks(1).isAfter(now.toLocalDate())) return;

        var parties = recommendations.recommendForEmail(id, now, settings.getSentPartyIds());
        if (parties.isEmpty()) return;
        if (settings.getRecommendationToken() == null) settings.setRecommendationToken(UUID.randomUUID());
        String url = webUrl.resolve(RecommendationUnsubscribeResource.PATH + "/" + settings.getRecommendationToken()).toString();
        var mail = email.compose(settings.getUser(), parties, url);
        settings.setLastRecommendationDate(now.toLocalDate());
        parties.stream().map(Party::getId).forEach(settings.getSentPartyIds()::add);
        em.flush();
        mailer.send(mail);
    }
}
