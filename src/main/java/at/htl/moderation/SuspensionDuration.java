package at.htl.moderation;

/** The suspension lengths an admin can choose. {@link SuspensionLength} adds the amount and unit of {@link #CUSTOM}. */
public enum SuspensionDuration {
    DAYS_7,
    MONTH_1,
    MONTHS_6,
    YEAR_1,
    PERMANENT,
    /** An amount and a unit entered by the admin, e.g. 5 minutes. */
    CUSTOM;

    public boolean isPermanent() {
        return this == PERMANENT;
    }
}
