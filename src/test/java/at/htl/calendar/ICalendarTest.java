package at.htl.calendar;

import org.junit.jupiter.api.Test;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

class ICalendarTest {
    @Test
    void longEventLinksAndUnicodeTextSurviveFolding() {
        URI origin = URI.create("https://calendar-subscriptions.partyhub.integration.example.org");
        String title = "🎉".repeat(30);
        LocalDateTime start = LocalDateTime.of(2027, 1, 20, 18, 0);
        CalendarEntry party = new CalendarEntry(42L, title, start, null, start, null, null);
        String feed = ICalendar.render(List.of(party), origin, ZoneOffset.UTC);

        assertTrue(feed.endsWith("\r\n"));
        for (String line : feed.split("\r\n")) {
            assertFalse(line.contains("\n") || line.contains("\r"));
            assertTrue(line.getBytes(StandardCharsets.UTF_8).length <= 75);
        }
        String unfolded = feed.replace("\r\n ", "");
        String link = origin + "/advancedPartyInfos/advancedPartyInfos.html?id=42";
        assertTrue(unfolded.contains("\r\nURL:" + link + "\r\n"));
        assertTrue(unfolded.contains("\r\nDESCRIPTION:" + link + "\r\n"));
        assertTrue(unfolded.contains("\r\nSUMMARY:" + title + "\r\n"));
    }
}
