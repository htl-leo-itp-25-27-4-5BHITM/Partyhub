package at.htl.calendar;

import java.time.Instant;
import java.time.LocalDateTime;

public record CalendarEntry(Long id, String title, LocalDateTime start, LocalDateTime end,
                            LocalDateTime created, Instant updated, String address) {}
