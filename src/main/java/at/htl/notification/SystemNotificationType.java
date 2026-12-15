package at.htl.notification;

/**
 * Types of system notifications, which PartyHub sends itself instead of a user. Stored in
 * {@code notification.type}; the database check constraint lists the same values.
 */
public enum SystemNotificationType {
    /** A report the recipient made was reviewed by an admin. */
    REPORT_REVIEWED,
    /** An admin canceled a party the recipient hosted, joined or was invited to. */
    PARTY_CANCELED_BY_ADMIN,
    /** A party was canceled because its host can no longer hold it; deliberately names no reason. */
    PARTY_CANCELED_HOST_UNAVAILABLE,
    /** An admin removed a photo the recipient uploaded. */
    MEDIA_REMOVED_BY_ADMIN,
    /** The team started working on a support ticket or appeal of the recipient. */
    SUPPORT_TICKET_IN_PROGRESS,
    /** The team answered a support ticket or appeal of the recipient. */
    SUPPORT_TICKET_ANSWERED,
    /** The team closed a support ticket or appeal of the recipient. */
    SUPPORT_TICKET_CLOSED
}
