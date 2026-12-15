package at.htl.support;

/** What a ticket is about. Stored in {@code support_ticket.category}; the check constraint lists the same values. */
public enum SupportCategory {
    QUESTION,
    PROBLEM,
    ACCOUNT,
    OTHER,
    /** An appeal against a suspension; only created from the suspension page. */
    APPEAL;

    /** Whether users may choose it when they open a ticket. */
    public boolean userSelectable() {
        return this != APPEAL;
    }
}
