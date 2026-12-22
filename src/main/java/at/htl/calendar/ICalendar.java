package at.htl.calendar;

import java.net.URI;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.List;

final class ICalendar {
    private static final DateTimeFormatter UTC = DateTimeFormatter.ofPattern("uuuuMMdd'T'HHmmss'Z'")
            .withZone(ZoneOffset.UTC);

    private ICalendar() {}

    static String render(List<CalendarEntry> entries, URI webUrl, ZoneId timeZone) {
        var calendar = new StringBuilder("""
                BEGIN:VCALENDAR
                VERSION:2.0
                PRODID:-//PartyHub//Party Calendar//EN
                X-WR-CALNAME:PartyHub
                """.replace("\n", "\r\n"));
        for (CalendarEntry event : entries) {
            var start = event.start().atZone(timeZone).toInstant();
            var end = event.end() == null ? start : event.end().atZone(timeZone).toInstant();
            if (!end.isAfter(start)) end = start.plusSeconds(3600);
            var modified = event.updated() == null ? event.created().atZone(timeZone).toInstant() : event.updated();

            line(calendar, "BEGIN:VEVENT");
            line(calendar, "UID:party-" + event.id() + "@" + webUrl.getHost());
            line(calendar, "DTSTAMP:" + UTC.format(modified));
            line(calendar, "LAST-MODIFIED:" + UTC.format(modified));
            line(calendar, "DTSTART:" + UTC.format(start));
            line(calendar, "DTEND:" + UTC.format(end));
            line(calendar, "SUMMARY:" + escape(event.title() == null ? "Party" : event.title()));
            if (event.address() != null && !event.address().isBlank()) {
                line(calendar, "LOCATION:" + escape(event.address()));
            }
            String partyUrl = webUrl.resolve("/advancedPartyInfos/advancedPartyInfos.html?id=" + event.id())
                    .toASCIIString();
            line(calendar, "URL:" + partyUrl);
            // Some subscription clients only expose the event notes.
            line(calendar, "DESCRIPTION:" + escape(partyUrl));
            line(calendar, "END:VEVENT");
        }
        line(calendar, "END:VCALENDAR");
        return calendar.toString();
    }

    private static String escape(String text) {
        return text.replace("\\", "\\\\").replace(",", "\\,").replace(";", "\\;")
                .replace("\r\n", "\\n").replace("\n", "\\n").replace("\r", "\\n")
                .replaceAll("[\\p{Cntrl}&&[^\\t]]", "");
    }

    // Fold at 75 UTF-8 bytes without splitting a code point.
    private static void line(StringBuilder calendar, String line) {
        int bytes = 0;
        for (int i = 0; i < line.length();) {
            int cp = line.codePointAt(i);
            int width = cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
            if (bytes + width > 75) {
                calendar.append("\r\n ");
                bytes = 1;
            }
            calendar.appendCodePoint(cp);
            bytes += width;
            i += Character.charCount(cp);
        }
        calendar.append("\r\n");
    }
}
