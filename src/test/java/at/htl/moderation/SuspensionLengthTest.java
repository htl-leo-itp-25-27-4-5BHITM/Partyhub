package at.htl.moderation;

import at.htl.moderation.SuspensionLength.Unit;
import jakarta.ws.rs.WebApplicationException;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.*;

class SuspensionLengthTest {

    static final LocalDateTime START = LocalDateTime.of(2027, 1, 31, 12, 0);

    @Test
    void customLengthsHaveAnEndAndALabel() {
        assertEquals(START.plusMinutes(5), SuspensionLength.custom(5, Unit.MINUTES).endsAt(START));
        assertEquals(START.plusHours(2), SuspensionLength.custom(2, Unit.HOURS).endsAt(START));
        assertEquals(START.plusDays(3), SuspensionLength.custom(3, Unit.DAYS).endsAt(START));
        assertEquals(LocalDateTime.of(2027, 2, 28, 12, 0), SuspensionLength.custom(1, Unit.MONTHS).endsAt(START));
        assertEquals("5 minutes", SuspensionLength.custom(5, Unit.MINUTES).label());
        assertEquals("1 minute", SuspensionLength.custom(1, Unit.MINUTES).label());
        assertEquals("1 hour", SuspensionLength.custom(1, Unit.HOURS).label());
        assertEquals("1 day", SuspensionLength.custom(1, Unit.DAYS).label());
        assertEquals("2 months", SuspensionLength.custom(2, Unit.MONTHS).label());
    }

    @Test
    void presetsKeepTheirEndAndLabel() {
        assertEquals(START.plusDays(7), SuspensionLength.of(SuspensionDuration.DAYS_7).endsAt(START));
        assertEquals("6 months", SuspensionLength.of(SuspensionDuration.MONTHS_6).label());
        assertNull(SuspensionLength.of(SuspensionDuration.PERMANENT).endsAt(START));
        assertTrue(SuspensionLength.of(SuspensionDuration.PERMANENT).isPermanent());
    }

    @Test
    void fiveYearsIsTheLimitForEveryUnit() {
        assertEquals(START.plusYears(5), SuspensionLength.custom(60, Unit.MONTHS).endsAt(START));
        rejected(() -> SuspensionLength.custom(61, Unit.MONTHS).endsAt(START));
        rejected(() -> SuspensionLength.custom(5 * 366 + 1, Unit.DAYS).endsAt(START));
        for (Unit unit : Unit.values()) {
            rejected(() -> SuspensionLength.custom(Integer.MAX_VALUE, unit).endsAt(START));
        }
    }

    @Test
    void amountAndUnitBelongToCustomLengthsOnly() {
        rejected(() -> SuspensionLength.custom(0, Unit.DAYS));
        rejected(() -> SuspensionLength.custom(-1, Unit.DAYS));
        rejected(() -> new SuspensionLength(SuspensionDuration.CUSTOM, null, Unit.DAYS));
        rejected(() -> new SuspensionLength(SuspensionDuration.CUSTOM, 5, null));
        rejected(() -> new SuspensionLength(SuspensionDuration.DAYS_7, 5, Unit.DAYS));
    }

    private static void rejected(org.junit.jupiter.api.function.Executable action) {
        assertEquals(400, assertThrows(WebApplicationException.class, action).getResponse().getStatus());
    }
}
