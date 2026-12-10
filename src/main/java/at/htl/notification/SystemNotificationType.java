package at.htl.notification;

/**
 * Types of system notifications, which PartyHub sends itself instead of a user. Stored in
 * {@code notification.type}; the database check constraint lists the same values.
 */
public enum SystemNotificationType {
    /** A report the recipient made was reviewed by an admin. */
    REPORT_REVIEWED
}
