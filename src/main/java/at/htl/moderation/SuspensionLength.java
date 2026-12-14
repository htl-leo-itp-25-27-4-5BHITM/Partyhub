package at.htl.moderation;

import jakarta.ws.rs.core.Response;

import java.time.LocalDateTime;

/**
 * How long a suspension lasts: a preset, permanent, or a custom amount and unit. Months and years are calendar
 * months and years.
 */
public record SuspensionLength(SuspensionDuration duration, Integer amount, Unit unit) {

    /** Anything longer is practically permanent, which is its own option. */
    static final int MAX_CUSTOM_YEARS = 5;

    public enum Unit {
        MINUTES("minute"), HOURS("hour"), DAYS("day"), MONTHS("month");

        private final String singular;

        Unit(String singular) {
            this.singular = singular;
        }
    }

    /** Rejects an amount or unit that is missing, not positive or given for anything but a custom length. */
    public SuspensionLength {
        if (duration == SuspensionDuration.CUSTOM) {
            if (amount == null || unit == null) {
                throw invalid("A custom length needs customAmount and customUnit");
            }
            if (amount < 1) {
                throw invalid("customAmount must be at least 1");
            }
        } else if (amount != null || unit != null) {
            throw invalid("customAmount and customUnit are only allowed with the duration CUSTOM");
        }
    }

    public static SuspensionLength of(SuspensionDuration preset) {
        return new SuspensionLength(preset, null, null);
    }

    public static SuspensionLength custom(int amount, Unit unit) {
        return new SuspensionLength(SuspensionDuration.CUSTOM, amount, unit);
    }

    public boolean isPermanent() {
        return duration.isPermanent();
    }

    /** English text for clients without their own translation; the app and e-mails translate the length themselves. */
    public String label() {
        return switch (duration) {
            case DAYS_7 -> "7 days";
            case MONTH_1 -> "1 month";
            case MONTHS_6 -> "6 months";
            case YEAR_1 -> "1 year";
            case PERMANENT -> "an unlimited time";
            case CUSTOM -> amount + " " + unit.singular + (amount == 1 ? "" : "s");
        };
    }

    /** End of a suspension that starts at {@code start}; null when permanent. Rejects custom lengths over the limit. */
    public LocalDateTime endsAt(LocalDateTime start) {
        return switch (duration) {
            case DAYS_7 -> start.plusDays(7);
            case MONTH_1 -> start.plusMonths(1);
            case MONTHS_6 -> start.plusMonths(6);
            case YEAR_1 -> start.plusYears(1);
            case PERMANENT -> null;
            case CUSTOM -> customEnd(start);
        };
    }

    private LocalDateTime customEnd(LocalDateTime start) {
        // An int amount of any unit stays far inside the LocalDateTime range, so this cannot overflow.
        LocalDateTime end = switch (unit) {
            case MINUTES -> start.plusMinutes(amount);
            case HOURS -> start.plusHours(amount);
            case DAYS -> start.plusDays(amount);
            case MONTHS -> start.plusMonths(amount);
        };
        if (end.isAfter(start.plusYears(MAX_CUSTOM_YEARS))) {
            throw ModerationService.fail(Response.Status.BAD_REQUEST, "suspension_too_long",
                    "A custom length can be at most " + MAX_CUSTOM_YEARS + " years; choose permanent instead");
        }
        return end;
    }

    private static RuntimeException invalid(String message) {
        return ModerationService.fail(Response.Status.BAD_REQUEST, "invalid_input", message);
    }
}
