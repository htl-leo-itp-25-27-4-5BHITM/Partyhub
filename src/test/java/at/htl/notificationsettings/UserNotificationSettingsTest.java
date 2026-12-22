package at.htl.notificationsettings;

import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

class UserNotificationSettingsTest {
    @Test
    void deliveryHistoryIsAnImmutableSnapshot() {
        var settings = new UserNotificationSettings();
        var thursday = LocalDate.of(2026, 12, 17);
        settings.recordRecommendations(thursday, Set.of(1L));
        var snapshot = settings.getSentPartyIds();
        assertThrows(UnsupportedOperationException.class, () -> snapshot.remove(1L));

        settings.recordRecommendations(thursday.plusWeeks(1), Set.of(2L));
        assertEquals(Set.of(1L), snapshot);
        assertEquals(Set.of(1L, 2L), settings.getSentPartyIds());
        assertEquals(thursday.plusWeeks(1), settings.getLastRecommendationDate());
    }
}
