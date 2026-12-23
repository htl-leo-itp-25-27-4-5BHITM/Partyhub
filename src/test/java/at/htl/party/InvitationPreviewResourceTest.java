package at.htl.party;

import at.htl.TestCleanup;
import at.htl.location.Location;
import at.htl.user.User;
import io.quarkus.narayana.jta.QuarkusTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import javax.imageio.ImageIO;
import java.io.ByteArrayInputStream;
import java.time.LocalDateTime;
import java.util.List;

import static io.restassured.RestAssured.given;
import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class InvitationPreviewResourceTest {
    @Inject EntityManager em;
    Long hostId;
    Long id;

    @AfterEach
    void cleanup() {
        if (hostId == null) return;
        QuarkusTransaction.requiringNew().run(() -> {
            em.createQuery("delete from PartyCoverPhoto c where c.partyId = :id").setParameter("id", id).executeUpdate();
            TestCleanup.removeUsers(em, List.of(hostId));
        });
    }

    @Test
    void metadataEscapesTextAndPosterRechecksCurrentVisibility() throws Exception {
        QuarkusTransaction.requiringNew().run(() -> {
            User host = new User();
            host.setDistinctName("Preview" + System.nanoTime());
            em.persist(host);
            hostId = host.getId();
            Location location = new Location();
            location.setAddress("Secret address");
            location.setLatitude(48.3);
            location.setLongitude(14.3);
            em.persist(location);
            Party party = new Party();
            party.setLocation(location);
            party.setHost_user(host);
            party.setTitle("Disco & \"friends\"><script>alert(1)</script>");
            party.setDescription("Secret description");
            party.setTime_start(LocalDateTime.of(2027, 7, 24, 20, 0));
            party.setTime_end(party.getTime_start().plusHours(2));
            em.persist(party);
            id = party.getId();
        });
        String page = "/p/" + id;
        String image = "/og/party/" + id + ".jpg";
        String initial = given().header("Accept-Language", "fr-FR").get(page).then().statusCode(200)
                .header("Cache-Control", containsString("no-store"))
                .body(containsString("Disco &amp;"), containsString("Voir la soirée"), containsString("20:00"),
                        containsString("property=\"og:image\" content=\"http"), containsString(image + "?v="),
                        containsString("advancedPartyInfos.html?id=" + id),
                        not(containsString("<script>")), not(containsString("Secret")))
                .extract().asString();
        given().header("Accept-Language", "en").get(page + "?lang=de").then().statusCode(200)
                .body(containsString("property=\"og:description\" content=\"Samstag"),
                        containsString("<p>Saturday"), containsString(page + "?lang=de"));
        String versioned = image + "?v=" + initial.split("jpg\\?v=")[1].split("\"")[0];
        byte[] jpeg = given().get(versioned).then().statusCode(200).contentType("image/jpeg").extract().asByteArray();
        assertEquals(1200, ImageIO.read(new ByteArrayInputStream(jpeg)).getWidth());

        byte[] cover = getClass().getResourceAsStream("/validation/valid.jpg").readAllBytes();
        QuarkusTransaction.requiringNew().run(() -> {
            PartyCoverPhoto photo = new PartyCoverPhoto();
            photo.partyId = id;
            photo.contentType = "image/jpeg";
            photo.imageBytes = cover;
            em.persist(photo);
        });
        given().get(page).then().statusCode(200).body(not(containsString(versioned)));
        given().get(image).then().statusCode(200).contentType("image/jpeg");

        QuarkusTransaction.requiringNew().run(() -> em.find(Party.class, id).setVisibility("PRIVATE"));
        for (String url : List.of(page, versioned, image)) {
            given().header("X-User-Id", hostId).get(url).then().statusCode(404).body(emptyString());
        }
    }

    @Test
    void privatePreviewUsesSharedLanguageWithoutChangingReaderLanguage() {
        given().header("Accept-Language", "fr").get("/invite?lang=en").then().statusCode(200)
                .body(containsString("property=\"og:title\" content=\"Private invitation\""),
                        containsString("property=\"og:description\" content=\"Sign in\""),
                        containsString("/invite?lang=en"), containsString("<p>Se connecter</p>"));
        given().header("Accept-Language", "fr").get("/invite?lang=invalid").then().statusCode(200)
                .body(containsString("property=\"og:title\" content=\"Invitation privée\""),
                        not(containsString("?lang=")));
    }

    @Test
    void incompleteAppLanguageCanLocalizeInvitationsOnly() {
        given().header("Accept-Language", "en").get("/invite?lang=ko").then().statusCode(200)
                .body(containsString("property=\"og:title\" content=\"비공개 초대장\""),
                        containsString("property=\"og:description\" content=\"로그인\""),
                        containsString("/invite?lang=ko"), containsString("<p>Sign in</p>"));
        given().header("Accept-Language", "ko-KR").get("/invite?lang=en").then().statusCode(200)
                .body(containsString("<html lang=\"ko\""), containsString("파티 보기"),
                        containsString("property=\"og:title\" content=\"Private invitation\""));
    }

    @Test
    void genericPreviewNeedsNoPartyOrCredentials() {
        given().get("/invite").then().statusCode(200)
                .body(containsString("Private invitation"), containsString("/og/invite.jpg"),
                        containsString("/notifications/notifications.html"), not(containsString("?id=")));
        given().get("/og/invite.jpg").then().statusCode(200).contentType("image/jpeg");
    }
}
