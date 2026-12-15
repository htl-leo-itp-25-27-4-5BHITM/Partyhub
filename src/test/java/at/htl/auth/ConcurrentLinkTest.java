package at.htl.auth;

import at.htl.user.User;
import at.htl.user.UserRepository;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.ws.rs.ClientErrorException;
import org.junit.jupiter.api.Test;

import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class ConcurrentLinkTest {
    @Inject UserRepository users;
    @Inject EntityManager em;

    @Test
    void competingSubjectsCannotReplaceOneAnother() throws Exception {
        Long id = QuarkusTransaction.requiringNew().call(() -> {
            User profile = new User();
            profile.setUsername("concurrent_link");
            profile.setEmail("link@example.com");
            users.persist(profile);
            return profile.getId();
        });
        var ready = new CyclicBarrier(2);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> tryLink(id, "first-subject", ready));
            var b = pool.submit(() -> tryLink(id, "second-subject", ready));
            boolean firstWon = a.get(15, TimeUnit.SECONDS);
            assertNotEquals(firstWon, b.get(15, TimeUnit.SECONDS));
            QuarkusTransaction.requiringNew().run(() ->
                    assertEquals(firstWon ? "first-subject" : "second-subject", users.getUser(id).getKeycloakId()));
        } finally {
            QuarkusTransaction.requiringNew().run(() -> em.remove(users.getUser(id)));
        }
    }

    private boolean tryLink(Long id, String subject, CyclicBarrier ready) {
        return QuarkusTransaction.requiringNew().call(() -> {
            User candidate = users.getUser(id);
            ready.await(10, TimeUnit.SECONDS);
            try {
                users.linkKeycloakId(candidate, subject);
                return true;
            } catch (ClientErrorException conflict) {
                assertEquals(409, conflict.getResponse().getStatus());
                return false;
            }
        });
    }
}
