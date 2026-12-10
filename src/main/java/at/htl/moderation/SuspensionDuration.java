package at.htl.moderation;

import java.time.LocalDateTime;

/** The suspension lengths an admin can choose. Months and years are calendar months and years. */
public enum SuspensionDuration {
    DAYS_7("7 days"),
    MONTH_1("1 month"),
    MONTHS_6("6 months"),
    YEAR_1("1 year"),
    PERMANENT("an unlimited time");

    private final String label;

    SuspensionDuration(String label) {
        this.label = label;
    }

    /** Used in "An admin suspended your account for …". */
    public String label() {
        return label;
    }

    public boolean isPermanent() {
        return this == PERMANENT;
    }

    /** End of a suspension that starts at {@code start}; null when permanent. */
    public LocalDateTime endsAt(LocalDateTime start) {
        return switch (this) {
            case DAYS_7 -> start.plusDays(7);
            case MONTH_1 -> start.plusMonths(1);
            case MONTHS_6 -> start.plusMonths(6);
            case YEAR_1 -> start.plusYears(1);
            case PERMANENT -> null;
        };
    }
}
