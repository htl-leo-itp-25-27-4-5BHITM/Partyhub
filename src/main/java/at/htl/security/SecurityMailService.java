package at.htl.security;

import io.quarkus.mailer.Mail;
import io.quarkus.mailer.reactive.ReactiveMailer;
import io.quarkus.qute.Engine;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

import java.time.Duration;

/**
 * Sends security mails (HTML + plain text) after commit, with three retries. Logs name the user
 * and template only, never the address's link or token.
 */
@ApplicationScoped
public class SecurityMailService {

    @Inject
    Logger logger;

    @Inject
    at.htl.validation.MailInput mailInput;

    @Inject
    ReactiveMailer mailer;

    @Inject
    Engine qute;

    @Inject
    at.htl.i18n.ServerMessages messages;

    @ConfigProperty(name = "partyhub.notifications.email.from", defaultValue = "noreply@partyhub.at")
    String emailFrom;

    void onCommitted(@Observes(during = TransactionPhase.AFTER_SUCCESS) SecurityMail mail) {
        send(mail);
    }

    /** email-change-done-new -> changeDoneNew (the key segment of the template's texts). */
    static String textKey(String template) {
        String[] parts = template.replaceFirst("^email-", "").split("-");
        StringBuilder key = new StringBuilder(parts[0]);
        for (int i = 1; i < parts.length; i++) {
            key.append(Character.toUpperCase(parts[i].charAt(0))).append(parts[i].substring(1));
        }
        return key.toString();
    }

    public void send(SecurityMail mail) {
        if (!mailInput.accepts(mail.to(), mail.subject())) {
            logger.infof("Skipping security mail %s for user %s: no address", mail.template(), mail.userId());
            return;
        }
        String html;
        String text;
        String subject;
        try {
            // Texts in the recipient's language; the mail data (name, addresses, links) fills their placeholders.
            java.util.Map<String, Object> params = new java.util.HashMap<>(mail.data());
            params.putIfAbsent("name", mail.data().get("displayName"));
            at.htl.i18n.ServerMessages.Texts t = messages.forLocale(messages.localeOf(mail.userId()), params);
            subject = t.get("mail.security." + textKey(mail.template()) + ".subject");
            java.util.Map<String, Object> data = new java.util.HashMap<>(mail.data());
            data.put("t", t);
            html = qute.getTemplate("emails/security/" + mail.template() + ".html").data(data).render();
            text = qute.getTemplate("emails/security/" + mail.template() + ".txt").data(data).render();
        } catch (RuntimeException e) {
            logger.errorf("Could not render security mail %s for user %s: %s", mail.template(), mail.userId(), e.getMessage());
            return;
        }
        mailer.send(Mail.withHtml(mail.to(), subject, html).setText(text).setFrom(emailFrom))
                .onFailure().retry().withBackOff(Duration.ofSeconds(1), Duration.ofSeconds(30)).atMost(3)
                .subscribe().with(
                        ok -> logger.infof("Security mail %s sent for user %s", mail.template(), mail.userId()),
                        failure -> logger.errorf("Security mail %s for user %s failed after retries: %s",
                                mail.template(), mail.userId(), failure.getMessage()));
    }
}
