package at.htl.support;

/**
 * OPEN (waiting for the team) → IN_PROGRESS (an admin works on it) → ANSWERED (waiting for the user) → CLOSED.
 * Stored in {@code support_ticket.status}; the check constraint lists the same values.
 */
public enum TicketStatus {
    OPEN,
    IN_PROGRESS,
    ANSWERED,
    CLOSED;

    /** Waiting for the team: counted on the admin overview and listed first in the queue. */
    public boolean waiting() {
        return this == OPEN || this == IN_PROGRESS;
    }
}
