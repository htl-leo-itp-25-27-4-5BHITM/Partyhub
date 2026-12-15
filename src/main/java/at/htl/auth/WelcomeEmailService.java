package at.htl.auth;

import at.htl.user.User;
import io.quarkus.mailer.Mail;
import io.quarkus.mailer.Mailer;
import io.quarkus.qute.Location;
import io.quarkus.qute.Template;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

@ApplicationScoped
public class WelcomeEmailService {

    @Inject
    at.htl.validation.MailInput mailInput;

    @Inject
    Logger logger;

    @Inject
    Mailer mailer;

    @Location("emails/welcome.html")
    Template welcomeHtml;

    @Location("emails/welcome.txt")
    Template welcomeText;

    @Inject
    at.htl.i18n.ServerMessages messages;

    @ConfigProperty(name = "partyhub.notifications.email.from", defaultValue = "noreply@partyhub.at")
    String emailFrom;

    @ConfigProperty(name = "partyhub.web.url", defaultValue = "http://localhost:8080")
    String webUrl;

    record Registration(User user) {}

    @Inject
    Event<Registration> registrations;

    void scheduleWelcome(User user) {
        registrations.fire(new Registration(user));
    }

    void afterCommit(@Observes(during = TransactionPhase.AFTER_SUCCESS) Registration registration) {
        sendWelcomeEmail(registration.user());
    }

    public void sendWelcomeEmail(User user) {
        if (user == null || user.getEmail() == null || !mailInput.accepts(user.getEmail(), "Welcome to PartyHub!")) {
            logger.debugf("Skipping welcome email for user %s: no email", user != null ? user.getId() : null);
            return;
        }

        String siteUrl = webUrl;

        try {
            // The recipient's language; a brand-new account has none yet, so this is usually English.
            String name = user.getDisplayName() != null ? user.getDisplayName() : user.getUsername();
            at.htl.i18n.ServerMessages.Texts t = messages.forUser(user, java.util.Map.of("name", name == null ? "" : name));
            String html = welcomeHtml
                    .data("t", t)
                    .data("userId", user.getId())
                    .data("siteUrl", siteUrl)
                    .render();

            String text = welcomeText
                    .data("t", t)
                    .data("userId", user.getId())
                    .data("siteUrl", siteUrl)
                    .render();

            mailer.send(Mail.withHtml(user.getEmail(), t.get("mail.welcome.subject"), html)
                    .setText(text)
                    .setFrom(emailFrom));

            logger.infof("Welcome email sent to user %s at %s", user.getId(), user.getEmail());
        } catch (Exception e) {
            logger.errorf("Failed to send welcome email to user %s: %s", user.getId(), e.getMessage());
        }
    }
}