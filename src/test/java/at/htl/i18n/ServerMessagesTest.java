package at.htl.i18n;

import at.htl.TestBase;
import at.htl.auth.WelcomeEmailService;
import at.htl.notification.Notification;
import at.htl.notification.OutOfAppNotificationService;
import at.htl.settings.UserSettings;
import at.htl.user.User;
import io.quarkus.mailer.Mail;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.*;

/** Server e-mails in the recipient's language, falling back to English (uses test messages_de). */
@QuarkusTest
public class ServerMessagesTest extends TestBase {

    @Inject
    EntityManager em;

    @Inject
    ServerMessages messages;

    @Inject
    WelcomeEmailService welcome;

    @Inject
    OutOfAppNotificationService outOfApp;

    @Inject
    MockMailbox mailbox;

    final List<Long> created = new ArrayList<>();

    @BeforeEach
    void clear() {
        mailbox.clear();
    }

    @AfterEach
    void cleanUp() {
        QuarkusTransaction.requiringNew().run(() -> at.htl.TestCleanup.removeUsers(em, created));
        created.clear();
    }

    private User user(String locale, String displayName) {
        long n = System.nanoTime();
        User[] user = new User[1];
        QuarkusTransaction.requiringNew().run(() -> {
            User u = new User();
            u.setUsername("msg-" + n);
            u.setDistinctName("msg_" + n);
            u.setDisplayName(displayName);
            u.setEmail("msg" + n + "@example.test");
            em.persist(u);
            if (locale != null) {
                UserSettings settings = new UserSettings(u.getId());
                settings.setLocale(locale);
                em.persist(settings);
            }
            user[0] = u;
        });
        created.add(user[0].getId());
        return user[0];
    }

    private Mail onlyMailTo(User user) {
        List<Mail> mails = mailbox.getMailsSentTo(user.getEmail());
        assertEquals(1, mails.size(), "mails to " + user.getEmail());
        return mails.getFirst();
    }

    @Test
    void welcomeMailIsGermanForAGermanAccountAndEscapesTheName() {
        User german = user("de", "Tom & <b>Jerry</b>");
        welcome.sendWelcomeEmail(german);
        Mail mail = onlyMailTo(german);
        assertEquals("Willkommen bei PartyHub!", mail.getSubject());
        assertTrue(mail.getHtml().contains("<html lang=\"de\" dir=\"ltr\">"), mail.getHtml());
        assertTrue(mail.getHtml().contains("Hallo Tom &amp; &lt;b&gt;Jerry&lt;/b&gt;!"), mail.getHtml());
        assertFalse(mail.getHtml().contains("<b>Jerry"));
        // Missing German texts fall back to English instead of showing keys.
        assertTrue(mail.getHtml().contains("Log In to PartyHub"));
        assertTrue(mail.getText().startsWith("Willkommen bei PartyHub!"));
    }

    @Test
    void welcomeMailIsEnglishWithoutAStoredLanguage() {
        User english = user(null, "Ada");
        welcome.sendWelcomeEmail(english);
        Mail mail = onlyMailTo(english);
        assertEquals("Welcome to PartyHub!", mail.getSubject());
        assertTrue(mail.getHtml().contains("<html lang=\"en\" dir=\"ltr\">"));
        assertTrue(mail.getHtml().contains("Hi Ada!"));
    }

    @Test
    void invitationMailFollowsTheRecipientsLanguage() {
        User host = user(null, "Hanna");
        User german = user("de", "Gerd");
        User english = user("en", "Emma");
        for (User recipient : List.of(german, english)) {
            Notification notification = new Notification(recipient, host, null, "Hanna invited you to the party \"Sommerfest\"")
                    .keyed("notifications.invitation.received", Notification.params("actor", "Hanna", "party", "Sommerfest"));
            outOfApp.sendNotification(notification);
        }
        assertEquals("Hanna hat dich zur Party „Sommerfest“ eingeladen", onlyMailTo(german).getText());
        assertEquals("Hanna invited you to the party \"Sommerfest\"", onlyMailTo(english).getText());
    }

    @Test
    void notificationsWithoutKeyKeepTheirStoredText() {
        User recipient = user("de", "Gerd");
        outOfApp.sendNotification(new Notification(recipient, null, null, "Legacy English text"));
        assertEquals("Legacy English text", onlyMailTo(recipient).getText());
    }

    @Test
    void unknownOrIncompleteLanguagesFallBackToEnglish() {
        assertEquals("en", messages.localeOf(user("ko", "Kim")), "ko is incomplete in the test registry");
        assertEquals("en", messages.localeOf(user("eo", "Eli")), "eo is complete in the test registry but has no server texts");
        assertEquals("en", messages.localeOf((Long) null));
        assertEquals("PartyHub-Neuigkeit", messages.forLocale("de", Map.of()).get("push.title"));
        assertEquals("PartyHub Update", messages.forLocale("xx", Map.of()).get("push.title"));
    }

    @Test
    void labelsAndPlaceholdersAreFilled() {
        ServerMessages.Texts de = messages.forLocale("de", Map.of());
        assertEquals("Ein Admin hat dein PartyHub-Konto für 7 Tage gesperrt.", de.format("mail.suspension.intro",
                Map.of("duration", de.label("enum.suspensionDuration", at.htl.moderation.SuspensionDuration.DAYS_7))));
        // A value that looks like a placeholder or a regex group is inserted literally.
        assertEquals("Hi {name} $1,", messages.forLocale("en", Map.of("name", "{name} $1")).get("mail.greeting"));
    }
}
