package at.htl.auth;

import at.htl.user.User;
import io.quarkus.mailer.MockMailbox;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class WelcomeEmailServiceTest {
    @Inject EntityManager em;
    @Inject MockMailbox mailbox;
    @Inject WelcomeEmailService welcome;

    @Test
    void onlyCommittedRegistrationSendsWelcomeMail() {
        String email = "registration-" + System.nanoTime() + "@example.test";
        QuarkusTransaction.begin();
        try {
            register(email);
            assertTrue(mailbox.getMailsSentTo(email).isEmpty());
        } finally {
            QuarkusTransaction.rollback();
        }
        assertTrue(mailbox.getMailsSentTo(email).isEmpty());
        Long id = QuarkusTransaction.requiringNew().call(() -> register(email));
        try {
            assertEquals(1, mailbox.getMailsSentTo(email).size());
        } finally {
            QuarkusTransaction.requiringNew().run(() -> em.remove(em.find(User.class, id)));
        }
    }

    private Long register(String email) {
        User user = new User();
        user.setUsername("welcome-test");
        user.setEmail(email);
        em.persist(user);
        welcome.scheduleWelcome(user);
        return user.getId();
    }
}
