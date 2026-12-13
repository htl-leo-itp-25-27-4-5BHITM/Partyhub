package at.htl.notification;

import at.htl.notificationsettings.NotificationCategory;
import at.htl.notificationsettings.UserNotificationSettings;
import at.htl.notificationsettings.UserNotificationSettingsRepository;
import at.htl.party.Party;
import at.htl.user.User;
import io.quarkus.mailer.Mail;
import io.quarkus.mailer.Mailer;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

@ApplicationScoped
public class OutOfAppNotificationService {

    @Inject
    at.htl.moderation.SuspensionRepository suspensions;

    @Inject
    at.htl.validation.MailInput mailInput;

    @Inject
    Logger logger;

    @Inject
    Mailer mailer;

    @Inject
    UserNotificationSettingsRepository settingsRepository;

    @Inject
    at.htl.i18n.ServerMessages messages;

    @ConfigProperty(name = "partyhub.notifications.email.from", defaultValue = "noreply@partyhub.at")
    String emailFrom;
    @ConfigProperty(name = "partyhub.notifications.email.enabled", defaultValue = "true")
    boolean emailEnabled;

    public void sendNotification(Notification notification) {
        if (notification == null) {
            return;
        }

        // In the recipient's language: keyed notifications are rendered from the server texts,
        // notifications stored before keys existed keep their English message.
        Party party = notification.getParty();
        at.htl.i18n.ServerMessages.Texts t = messages.forUser(notification.getRecipient(), java.util.Map.of());
        String subject = party != null
                ? t.format("mail.notification.subject", java.util.Map.of("party", party.getTitle()))
                : t.get("mail.notification.subjectNoParty");
        String body = notification.getMessageKey() != null
                ? t.format(notification.getMessageKey(), notification.getMessageParams())
                : notification.getMessage();
        send(notification.getRecipient(), subject, body);
    }

    /** A notification e-mail built from server texts in the recipient's language. */
    public void sendLocalized(User recipient, String subjectKey, String bodyKey, java.util.Map<String, ?> params,
                              NotificationCategory category) {
        if (recipient == null) {
            return;
        }
        at.htl.i18n.ServerMessages.Texts t = messages.forUser(recipient, params);
        send(recipient, t.get(subjectKey), t.get(bodyKey), category);
    }

    /** Sends a notification e-mail if the recipient's settings allow this category by e-mail. */
    public void send(User recipient, String subject, String message, NotificationCategory category) {
        if (recipient == null) {
            return;
        }
        UserNotificationSettings settings = recipient.getId() == null ? null
                : settingsRepository.findByUserId(recipient.getId()).orElse(null);
        if (!UserNotificationSettings.allows(settings, category, true)) {
            logger.debugf("Skipping email for user %s: %s disabled", recipient.getId(), category);
            return;
        }
        send(recipient, subject, message);
    }

    /** Sends without checking preferences; callers have already checked them. */
    public void send(User recipient, String subject, String message) {
        if (recipient == null || message == null || message.isBlank()) {
            return;
        }

        // Check if email notifications are globally enabled
        if (!emailEnabled) {
            logger.debugf("Skipping email for user %s: email notifications disabled globally", recipient != null ? recipient.getId() : null);
            return;
        }
        if (recipient.getId() != null && suspensions.isSuspended(recipient.getId())) {
            logger.debugf("Skipping email for user %s: account suspended", recipient.getId());
            return;
        }

        sendEmail(recipient, subject, message);
    }

    /** The one e-mail a suspended user still receives: the notice of their suspension. Never throws. */
    public void sendSuspensionNotice(User recipient, String subject, String message) {
        if (recipient == null || !emailEnabled) {
            return;
        }
        sendEmail(recipient, subject, message);
    }

    private void sendEmail(User recipient, String subject, String message) {
        String to = recipient.getEmail();
        if (!mailInput.accepts(to, subject)) {
            logger.debugf("Skipping email notification for user %s: no email address", recipient.getId());
            return;
        }

        try {
            logger.debugf("Sending notification email to user %s", recipient.getId());
            mailer.send(Mail.withText(to, subject, message).setFrom(emailFrom));
        } catch (RuntimeException e) {
            logger.warnf(
                    e,
                    "Skipping email notification for user %s because mail delivery failed: %s",
                    recipient.getId(),
                    e.getMessage());
        }
    }

    private boolean isBlank(String value) {
        return value == null || value.isBlank();
    }
}
