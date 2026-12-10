package at.htl.report;

/** OPEN → IN_REVIEW → DISMISSED or ACTION_TAKEN. Resolved reports never change again. */
public enum ReportStatus {
    OPEN,
    IN_REVIEW,
    /** Reviewed, no violation found. */
    DISMISSED,
    /** Reviewed, an admin acted on the target. */
    ACTION_TAKEN;

    public boolean isPending() {
        return this == OPEN || this == IN_REVIEW;
    }
}
