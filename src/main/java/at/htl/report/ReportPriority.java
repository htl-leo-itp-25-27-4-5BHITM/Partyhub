package at.htl.report;

/** How urgent a reported target is, most urgent first: the order of the constants is the order of the queue. */
public enum ReportPriority {
    HIGH, NORMAL, LOW;

    /** The more urgent of two priorities. */
    ReportPriority or(ReportPriority other) {
        return compareTo(other) <= 0 ? this : other;
    }
}
