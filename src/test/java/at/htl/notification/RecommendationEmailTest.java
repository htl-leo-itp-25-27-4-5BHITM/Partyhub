package at.htl.notification;

import at.htl.party.Party;
import at.htl.settings.UserSettings;
import at.htl.user.User;
import io.quarkus.test.TestTransaction;
import io.quarkus.test.junit.QuarkusTest;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

@QuarkusTest
class RecommendationEmailTest {
    private static final String UNSUBSCRIBE = "https://example.test/unsubscribe/token";

    @Inject EntityManager em;
    @Inject RecommendationEmail email;

    @Test
    @TestTransaction
    void localizesContentAndIncludesPartyAndOneClickLinks() {
        User user = new User();
        user.setUsername("recommendation-mail");
        user.setEmail("picks@example.test");
        em.persist(user);
        var settings = new UserSettings(user.getId());
        settings.setLocale("fr");
        em.persist(settings);

        Party party = new Party();
        party.setId(42L);
        party.setTitle("Sommerfest");
        party.setTime_start(LocalDateTime.of(2027, 7, 31, 18, 30));
        party.setRecommendationReason("friends");
        var mail = email.compose(user, List.of(party), UNSUBSCRIBE);
        assertEquals("Les soirées que PartyHub vous recommande", mail.getSubject());
        assertTrue(mail.getText().contains("Sommerfest"));
        assertTrue(mail.getText().contains("18:30"));
        assertTrue(mail.getText().contains("Vos amis y vont"));
        assertTrue(mail.getText().contains("/advancedPartyInfos/advancedPartyInfos.html?id=42"));
        assertTrue(mail.getText().contains("Se désabonner des recommandations hebdomadaires de soirées\n" + UNSUBSCRIBE));
        assertEquals(List.of("<" + UNSUBSCRIBE + ">"), mail.getHeaders().get("List-Unsubscribe"));
        assertEquals(List.of("List-Unsubscribe=One-Click"), mail.getHeaders().get("List-Unsubscribe-Post"));
    }

    @Test
    void rejectsUnsafeRecipientsAndHeaderValues() {
        User user = new User();
        user.setEmail("bad@example.test\r\nBcc: other@example.test");
        var parties = List.of(new Party());
        assertThrows(IllegalArgumentException.class, () -> email.compose(user, parties, UNSUBSCRIBE));
        user.setEmail("picks@example.test");
        assertThrows(IllegalArgumentException.class, () -> email.compose(user, parties, UNSUBSCRIBE + "\r\nX: test"));
        assertThrows(IllegalArgumentException.class, () -> email.compose(user, List.of(), UNSUBSCRIBE));
    }
}
