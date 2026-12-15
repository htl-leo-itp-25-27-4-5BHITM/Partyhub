package at.htl.support;

import at.htl.moderation.UserSuspension;
import at.htl.user.User;
import jakarta.persistence.*;
import jakarta.ws.rs.core.Response;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.LocalDateTime;

/**
 * A user's support ticket or appeal. Owns the status rules: a message from the user puts an answered ticket back in
 * the team's queue, a reply from the team answers it, and only the transitions below are possible.
 */
@Entity
@Table(name = "support_ticket", indexes = {
        @Index(name = "support_ticket_user_status_idx", columnList = "user_id, status"),
        @Index(name = "support_ticket_user_created_idx", columnList = "user_id, created_at"),
        @Index(name = "support_ticket_queue_idx", columnList = "status, waiting_since")
})
public class SupportTicket {

    public static final int MAX_MESSAGES = 100;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false, updatable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    User user;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 16, updatable = false)
    SupportCategory category;

    /** Null for appeals. */
    @Column(name = "subject", length = 120, updatable = false)
    String subject;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    TicketStatus status = TicketStatus.OPEN;

    /** The appealed suspension; set for appeals only. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "suspension_id", updatable = false)
    @OnDelete(action = OnDeleteAction.SET_NULL)
    UserSuspension suspension;

    @Column(name = "message_count", nullable = false)
    int messageCount;

    @Column(name = "created_at", nullable = false, updatable = false)
    LocalDateTime createdAt;

    @Column(name = "last_activity_at", nullable = false)
    LocalDateTime lastActivityAt;

    @Column(name = "waiting_since")
    LocalDateTime waitingSince;

    @Column(name = "closed_at")
    LocalDateTime closedAt;

    protected SupportTicket() {
    }

    SupportTicket(User user, SupportCategory category, String subject, UserSuspension suspension, LocalDateTime now) {
        this.user = user;
        this.category = category;
        this.subject = subject;
        this.suspension = suspension;
        this.createdAt = now;
        this.lastActivityAt = now;
        this.waitingSince = now;
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public SupportCategory getCategory() { return category; }
    public String getSubject() { return subject; }
    public TicketStatus getStatus() { return status; }
    public UserSuspension getSuspension() { return suspension; }
    public int getMessageCount() { return messageCount; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getLastActivityAt() { return lastActivityAt; }
    public LocalDateTime getWaitingSince() { return waitingSince; }
    public LocalDateTime getClosedAt() { return closedAt; }

    public boolean isAppeal() {
        return category == SupportCategory.APPEAL;
    }

    /** Adds a message from the user; an answered ticket waits for the team again. */
    SupportMessage userWrote(String body, LocalDateTime now) {
        SupportMessage message = add(SupportMessage.Author.USER, null, null, body, now);
        if (status == TicketStatus.ANSWERED) {
            status = TicketStatus.OPEN;
            waitingSince = now;
        }
        return message;
    }

    /** Adds the team's reply; the ticket then waits for the user. */
    SupportMessage teamReplied(String adminSub, String adminUsername, String body, LocalDateTime now) {
        SupportMessage message = add(SupportMessage.Author.TEAM, adminSub, adminUsername, body, now);
        status = TicketStatus.ANSWERED;
        waitingSince = null;
        return message;
    }

    /** Changes the status as an admin or, for {@code CLOSED} only, as the user. */
    void changeStatus(TicketStatus target, LocalDateTime now) {
        boolean allowed = switch (target) {
            case IN_PROGRESS -> status == TicketStatus.OPEN || status == TicketStatus.ANSWERED;
            case CLOSED -> status != TicketStatus.CLOSED;
            case OPEN -> status == TicketStatus.CLOSED;
            case ANSWERED -> false; // only through a reply
        };
        if (!allowed) {
            throw SupportService.fail(Response.Status.CONFLICT, "ticket_status_conflict",
                    "The ticket cannot change to this status");
        }
        if (target == TicketStatus.IN_PROGRESS && waitingSince == null) {
            waitingSince = now;
        }
        if (target == TicketStatus.OPEN) {
            waitingSince = now;
            closedAt = null;
        }
        if (target == TicketStatus.CLOSED) {
            waitingSince = null;
            closedAt = now;
        }
        status = target;
        lastActivityAt = now;
    }

    private SupportMessage add(SupportMessage.Author author, String adminSub, String adminUsername, String body,
                               LocalDateTime now) {
        if (status == TicketStatus.CLOSED) {
            throw SupportService.fail(Response.Status.CONFLICT, "ticket_closed", "This ticket is closed");
        }
        if (messageCount >= MAX_MESSAGES) {
            throw SupportService.fail(Response.Status.CONFLICT, "ticket_full", "This ticket has too many messages");
        }
        messageCount++;
        lastActivityAt = now;
        return new SupportMessage(this, author, adminSub, adminUsername, body, now);
    }
}
