package at.htl.resource;

import at.htl.TestBase;
import at.htl.user.User;
import at.htl.user.AccountCleanup;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import java.nio.file.Files;
import java.nio.file.Path;
import at.htl.party.Party;
import at.htl.location.Location;
import io.quarkus.narayana.jta.QuarkusTransaction;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import java.time.LocalDateTime;
import static org.junit.jupiter.api.Assertions.*;
import at.htl.security.KeycloakAccountService;
import at.htl.security.ReauthPolicy;
import io.quarkus.test.junit.*;
import io.quarkus.test.security.TestSecurity;
import org.junit.jupiter.api.Test;

import static io.restassured.RestAssured.given;
import static org.mockito.Mockito.*;

@QuarkusTest
class AccountDeletionTest extends TestBase {
    @Inject EntityManager em;
    @Inject AccountCleanup cleanup;
    @Inject at.htl.user.AccountDeletionResource deletion;
    @ConfigProperty(name = "partyhub.profile-picture.upload-dir") String profiles;
    @ConfigProperty(name = "partyhub.media.upload-dir") String gallery;

    @Test
    void anonymousCannotDelete() {
        given().header("X-Confirm-Deletion", "permanent").delete("/api/users/me").then().statusCode(401);
    }

    @Test
    @TestSecurity(user = "deletion-test")
    void requiresConfirmationAndFreshLoginAndPreventsRecreation() throws Exception {
        var policy = mock(ReauthPolicy.class);
        QuarkusMock.installMockForType(policy, ReauthPolicy.class);
        var keycloak = mock(KeycloakAccountService.class);
        QuarkusMock.installMockForType(keycloak, KeycloakAccountService.class);
        when(keycloak.registeredWithGoogle(any(), eq("deletion-test"))).thenReturn(true);
        int userId = given().get("/api/users/me").then().statusCode(200).extract().path("id");
        String profile = given().multiPart("file", "user.png", ImageFixtures.png(640), "image/png")
                .post("/api/users/{id}/upload-profile-picture", userId)
                .then().statusCode(200).extract().path("filename");
        given().delete("/api/users/me").then().statusCode(400);
        given().header("X-Confirm-Deletion", "permanent").delete("/api/users/me").then().statusCode(403);
        given().get("/api/users/me/deletion").then().statusCode(200)
                .body("google", org.hamcrest.Matchers.is(true));
        when(policy.recentlyAuthenticated()).thenReturn(true);
        int ticketId = given().contentType("application/json")
                .body(java.util.Map.of("category", "ACCOUNT", "subject", "Before I go", "message", "Please keep nothing."))
                .post("/api/support/tickets").then().statusCode(201).extract().path("id");
        long hostedId = QuarkusTransaction.requiringNew().call(() -> {
            User actor = em.createQuery("from User where keycloakId = 'deletion-test'", User.class).getSingleResult();
            User other = new User();
            other.setUsername("deletion_other");
            em.persist(other);
            Location location = new Location();
            em.persist(location);
            Party hosted = party(actor, location, "Active");
            hosted.getUsers().add(other);
            Party joined = party(other, location, "Unrelated");
            joined.getUsers().add(actor);
            Location exclusive = new Location();
            exclusive.setAddress("deletion-only");
            em.persist(exclusive);
            party(actor, exclusive, "Past").setTime_start(LocalDateTime.now().minusDays(2));
            return hosted.getId();
        });
        int mediaId = given().multiPart("file", "party.png", ImageFixtures.png(640), "image/png")
                .post("/api/parties/{id}/media/upload", hostedId)
                .then().statusCode(200).extract().path("[0].id");
        String media = QuarkusTransaction.requiringNew().call(() -> em.find(at.htl.media.Media.class, (long) mediaId).getFile());
        var files = java.util.List.of(Path.of(profiles, profile), Path.of(profiles, profile + ".preview"),
                Path.of(gallery, media), Path.of(gallery, media + ".preview"));
        files.forEach(path -> assertTrue(Files.exists(path)));
        given().header("X-Confirm-Deletion", "permanent").delete("/api/users/me").then().statusCode(409)
                .body("blockers[0].title", org.hamcrest.Matchers.equalTo("Active"));
        QuarkusTransaction.requiringNew().run(() -> {
            Party hosted = em.find(Party.class, hostedId);
            hosted.setTime_start(LocalDateTime.now().minusDays(1));
        });
        doThrow(new KeycloakAccountService.KeycloakUnavailableException("unavailable"))
                .doNothing().when(keycloak).requireDeletionAccess("deletion-test");
        given().header("X-Confirm-Deletion", "permanent").delete("/api/users/me").then().statusCode(503);
        given().get("/api/users/me").then().statusCode(200);
        QuarkusTransaction.requiringNew().run(() -> {
            assertNotNull(em.find(Party.class, hostedId));
            assertEquals(0L, em.createQuery("select count(d) from AccountDeletion d where d.subject = :subject", Long.class)
                    .setParameter("subject", "deletion-test").getSingleResult());
        });
        // Roll back after every local delete ran. No external cleanup may escape this transaction.
        class SimulatedFailure extends RuntimeException {}
        assertThrows(SimulatedFailure.class, () -> QuarkusTransaction.requiringNew().run(() -> {
            assertEquals(202, deletion.delete("permanent").getStatus());
            assertNull(em.find(User.class, (long) userId));
            throw new SimulatedFailure();
        }));
        QuarkusTransaction.requiringNew().run(() -> {
            assertNotNull(em.find(User.class, (long) userId));
            assertNotNull(em.find(Party.class, hostedId));
            assertNotNull(em.find(at.htl.support.SupportTicket.class, (long) ticketId));
        });
        verify(keycloak, never()).deleteIdentity(anyString());
        files.forEach(path -> assertTrue(Files.exists(path)));
        given().header("X-Confirm-Deletion", "permanent").delete("/api/users/me").then().statusCode(202);
        given().get("/api/users/me").then().statusCode(401);
        String digest = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest("deletion-test".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        doThrow(new KeycloakAccountService.KeycloakUnavailableException("temporary"))
                .doNothing().when(keycloak).deleteIdentity("deletion-test");
        cleanup.process(digest);
        cleanup.process(digest);
        verify(keycloak, times(1)).deleteIdentity("deletion-test");
        QuarkusTransaction.requiringNew().run(() -> {
            assertEquals(1, em.createQuery("update AccountDeletion set nextAttempt = :now where digest = :digest " +
                            "and nextAttempt > :now and subject is not null and files is null")
                    .setParameter("now", java.time.Instant.now()).setParameter("digest", digest).executeUpdate());
        });
        cleanup.process(digest);
        cleanup.process(digest);
        verify(keycloak, times(2)).deleteIdentity("deletion-test");
        files.forEach(path -> assertFalse(Files.exists(path)));
        QuarkusTransaction.requiringNew().run(() -> {
            assertNull(em.find(User.class, (long) userId));
            assertEquals(0L, em.createQuery("select count(l) from Location l where l.address = :address", Long.class)
                    .setParameter("address", "deletion-only").getSingleResult());
            assertEquals(1L, em.createQuery("select count(d) from AccountDeletion d where d.digest = :digest " +
                            "and d.subject is null and d.issuer is null and d.files is null and d.nextAttempt is null", Long.class)
                    .setParameter("digest", digest).getSingleResult());
            assertNull(em.find(Party.class, hostedId));
            assertNull(em.find(at.htl.support.SupportTicket.class, (long) ticketId));
            assertEquals(0L, em.createQuery("SELECT COUNT(m) FROM SupportMessage m WHERE m.ticket.id = :id", Long.class)
                    .setParameter("id", (long) ticketId).getSingleResult());
            Party joined = em.createQuery("from Party where host_user.username = 'deletion_other'", Party.class).getSingleResult();
            assertTrue(joined.getUsers().isEmpty());
            User other = joined.getHost_user();
            Location location = joined.getLocation();
            em.remove(joined);
            em.remove(other);
            em.remove(location);
        });
    }

    private Party party(User owner, Location location, String title) {
        Party party = new Party();
        party.setLocation(location);
        party.setHost_user(owner);
        party.setTime_start(LocalDateTime.now().plusDays(1));
        party.setTitle(title);
        em.persist(party);
        return party;
    }
}
