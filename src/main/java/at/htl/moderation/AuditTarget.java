package at.htl.moderation;

import at.htl.report.ReportTargetType;

/** What an admin action is about. Stored in {@code admin_action.target_type}; the check constraint lists the same values. */
public enum AuditTarget {
    USER,
    PARTY,
    /** A gallery photo. */
    MEDIA,
    /** A support ticket. */
    TICKET;

    /** The audit target of a reported item; reports and the audit log share the names. */
    public static AuditTarget of(ReportTargetType type) {
        return valueOf(type.name());
    }
}
