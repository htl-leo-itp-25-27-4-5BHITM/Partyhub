package at.htl.support;

import at.htl.moderation.AccountSuspendedException;
import at.htl.moderation.SuspensionRepository;
import at.htl.moderation.UserSuspension;
import at.htl.notification.Notification;
import at.htl.notification.NotificationRepository;
import at.htl.notification.SystemNotificationType;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.owasp.encoder.Encode;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Support tickets and appeals. Every write must run inside the caller's transaction. Output text is HTML-encoded;
 * users only ever see "the team" as the author of admin replies.
 */
@ApplicationScoped
public class SupportService {

    static final int MAX_NOT_CLOSED = 5;
    static final int DAILY_LIMIT = 10;
    static final Duration LIMIT_WINDOW = Duration.ofHours(24);
    static final int NOTIFICATION_SUBJECT_MAX = 80;

    // ---------- views ----------

    public record MessageView(long id, boolean fromTeam, String admin, String body, LocalDateTime createdAt) {}

    public record TicketSummary(long id, SupportCategory category, String subject, TicketStatus status,
                                int messages, LocalDateTime createdAt, LocalDateTime lastActivityAt) {}

    public record TicketDetail(long id, SupportCategory category, String subject, TicketStatus status,
                               boolean canWrite, int messages, int maxMessages, LocalDateTime createdAt,
                               LocalDateTime lastActivityAt, LocalDateTime closedAt, List<MessageView> conversation) {}

    public record QueueEntry(long id, SupportCategory category, String subject, TicketStatus status, long userId,
                             String userHandle, int messages, LocalDateTime createdAt, LocalDateTime lastActivityAt,
                             LocalDateTime waitingSince) {}

    public record QueuePage(int page, int size, long total, List<QueueEntry> items) {}

    /**
     * Open tickets for the admins' alert: how many there are, how many became open after {@code since} (0 without
     * it), the most recent one and the server time to send as the next {@code since}.
     */
    public record Attention(long open, long newSince, QueueEntry latest, LocalDateTime checkedAt) {}

    public record UserInfo(long id, String handle, String displayName, boolean suspended) {}

    public record AppealedSuspension(long id, LocalDateTime startsAt, LocalDateTime endsAt, boolean permanent,
                                     boolean active, LocalDateTime liftedAt, String category, String categoryLabel,
                                     String durationLabel) {}

    public record AdminDetail(TicketDetail ticket, UserInfo user, AppealedSuspension suspension) {}

    @Inject
    EntityManager em;

    @Inject
    SuspensionRepository suspensions;

    @Inject
    NotificationRepository notifications;

    // ---------- users ----------

    public SupportTicket open(User user, SupportCategory category, String subject, String message, LocalDateTime now) {
        if (category == null || !category.userSelectable()) {
            throw fail(Response.Status.BAD_REQUEST, "invalid_input", "category must be QUESTION, PROBLEM, ACCOUNT or OTHER");
        }
        lockAndCheckLimits(user, now);
        SupportTicket ticket = new SupportTicket(user, category, subject.strip(), null, now);
        em.persist(ticket);
        em.persist(ticket.userWrote(message.strip(), now));
        return ticket;
    }

    /** The appeal of the user's active suspension. */
    public SupportTicket appeal(User user, String message, LocalDateTime now) {
        // Serialises the user's requests, so the one-appeal check and the limits hold under concurrency.
        em.lock(user, LockModeType.PESSIMISTIC_WRITE);
        UserSuspension suspension = suspensions.active(user.getId(), now)
                .orElseThrow(() -> fail(Response.Status.CONFLICT, "not_suspended", "Your account is not suspended"));
        if (appealOf(suspension.getId()).isPresent()) {
            throw fail(Response.Status.CONFLICT, "appeal_exists", "You already appealed this suspension");
        }
        checkLimits(user, now);
        SupportTicket ticket = new SupportTicket(user, SupportCategory.APPEAL, null, suspension, now);
        em.persist(ticket);
        em.persist(ticket.userWrote(message.strip(), now));
        return ticket;
    }

    public Optional<SupportTicket> appealOf(long suspensionId) {
        return em.createQuery("SELECT t FROM SupportTicket t WHERE t.suspension.id = :suspension", SupportTicket.class)
                .setParameter("suspension", suspensionId)
                .getResultStream().findFirst();
    }

    /** The user's tickets, newest activity first. */
    public List<TicketSummary> list(long userId) {
        return em.createQuery("SELECT t FROM SupportTicket t WHERE t.user.id = :user "
                        + "ORDER BY t.lastActivityAt DESC, t.id DESC", SupportTicket.class)
                .setParameter("user", userId)
                .getResultStream()
                .map(SupportService::summary)
                .toList();
    }

    /**
     * The user's own ticket, locked for writing when asked. Someone else's ticket is not found. While the user is
     * suspended only their appeals are available; anything else gets the suspension response.
     */
    public SupportTicket owned(User user, long ticketId, boolean forWriting, LocalDateTime now) {
        SupportTicket ticket = forWriting ? em.find(SupportTicket.class, ticketId, LockModeType.PESSIMISTIC_WRITE)
                : em.find(SupportTicket.class, ticketId);
        if (ticket == null || !ticket.getUser().getId().equals(user.getId())) {
            throw notFound();
        }
        if (!ticket.isAppeal()) {
            suspensions.active(user.getId(), now).ifPresent(s -> {
                throw new AccountSuspendedException(s);
            });
        }
        return ticket;
    }

    public void userWrites(SupportTicket ticket, String message, LocalDateTime now) {
        em.persist(ticket.userWrote(message.strip(), now));
    }

    public void userCloses(SupportTicket ticket, LocalDateTime now) {
        ticket.changeStatus(TicketStatus.CLOSED, now);
    }

    public TicketDetail userView(SupportTicket ticket) {
        return detail(ticket, false);
    }

    // ---------- admins ----------

    /**
     * Without a status: tickets that are not closed, waiting ones first, each group longest waiting first.
     * Closed tickets: newest closed first.
     */
    public QueuePage queue(TicketStatus status, SupportCategory category, int page, int size) {
        String where = " WHERE " + (status == null ? "t.status <> :closed" : "t.status = :status")
                + (category == null ? "" : " AND t.category = :category");
        String order = status == TicketStatus.CLOSED ? " ORDER BY t.closedAt DESC, t.id DESC"
                : " ORDER BY CASE WHEN t.status IN :waiting THEN 0 ELSE 1 END, "
                + "COALESCE(t.waitingSince, t.lastActivityAt), t.id";
        var count = em.createQuery("SELECT COUNT(t) FROM SupportTicket t" + where, Long.class);
        var rows = em.createQuery("SELECT t FROM SupportTicket t JOIN FETCH t.user" + where + order, SupportTicket.class);
        for (var query : List.<jakarta.persistence.TypedQuery<?>>of(count, rows)) {
            if (status == null) query.setParameter("closed", TicketStatus.CLOSED);
            else query.setParameter("status", status);
            if (category != null) query.setParameter("category", category);
        }
        if (status != TicketStatus.CLOSED) rows.setParameter("waiting", List.of(TicketStatus.OPEN, TicketStatus.IN_PROGRESS));
        List<QueueEntry> items = rows.setFirstResult(page * size).setMaxResults(size).getResultStream()
                .map(SupportService::entry)
                .toList();
        return new QueuePage(page, size, count.getSingleResult(), items);
    }

    /** Open tickets (waiting for the team) for the admins' alert; see {@link Attention}. */
    public Attention attention(LocalDateTime since, LocalDateTime now) {
        long open = em.createQuery("SELECT COUNT(t) FROM SupportTicket t WHERE t.status = :open", Long.class)
                .setParameter("open", TicketStatus.OPEN).getSingleResult();
        long newSince = since == null || open == 0 ? 0 : em.createQuery(
                        "SELECT COUNT(t) FROM SupportTicket t WHERE t.status = :open AND t.waitingSince > :since", Long.class)
                .setParameter("open", TicketStatus.OPEN).setParameter("since", since).getSingleResult();
        QueueEntry latest = open == 0 ? null : em.createQuery("SELECT t FROM SupportTicket t JOIN FETCH t.user "
                        + "WHERE t.status = :open ORDER BY t.waitingSince DESC, t.id DESC", SupportTicket.class)
                .setParameter("open", TicketStatus.OPEN).setMaxResults(1).getResultStream()
                .map(SupportService::entry).findFirst().orElse(null);
        return new Attention(open, newSince, latest, now);
    }

    private static QueueEntry entry(SupportTicket t) {
        return new QueueEntry(t.getId(), t.getCategory(), enc(t.getSubject()), t.getStatus(),
                t.getUser().getId(), enc(t.getUser().getDistinctName()), t.getMessageCount(), t.getCreatedAt(),
                t.getLastActivityAt(), t.getWaitingSince());
    }

    public SupportTicket find(long ticketId, boolean forWriting) {
        SupportTicket ticket = forWriting ? em.find(SupportTicket.class, ticketId, LockModeType.PESSIMISTIC_WRITE)
                : em.find(SupportTicket.class, ticketId);
        if (ticket == null) {
            throw notFound();
        }
        return ticket;
    }

    public AdminDetail adminView(SupportTicket ticket, LocalDateTime now) {
        User user = ticket.getUser();
        UserSuspension s = ticket.getSuspension();
        AppealedSuspension suspension = s == null ? null : new AppealedSuspension(s.getId(), s.getStartsAt(),
                s.getEndsAt(), s.getLength().isPermanent(), s.isActive(now), s.getLiftedAt(), s.getCategory().name(),
                s.getCategory().label(), s.getLength().label());
        return new AdminDetail(detail(ticket, true),
                new UserInfo(user.getId(), enc(user.getDistinctName()), enc(user.getDisplayName()),
                        suspensions.active(user.getId(), now).isPresent()),
                suspension);
    }

    /** The team's reply; tells the user. */
    public void teamReplies(SupportTicket ticket, String adminSub, String adminUsername, String message, LocalDateTime now) {
        em.persist(ticket.teamReplied(adminSub, adminUsername, message.strip(), now));
        notify(ticket, SystemNotificationType.SUPPORT_TICKET_ANSWERED, "answered", "The PartyHub team answered");
    }

    /** An admin's status change; starting the work and closing tell the user. */
    public void adminChangesStatus(SupportTicket ticket, TicketStatus status, LocalDateTime now) {
        ticket.changeStatus(status, now);
        if (status == TicketStatus.IN_PROGRESS) {
            notify(ticket, SystemNotificationType.SUPPORT_TICKET_IN_PROGRESS, "inProgress", "The PartyHub team is working on");
        }
        if (status == TicketStatus.CLOSED) {
            notify(ticket, SystemNotificationType.SUPPORT_TICKET_CLOSED, "closed", "The PartyHub team closed");
        }
    }

    /** Display data of the ticket for the audit log, as it is now. */
    public static Map<String, Object> snapshot(SupportTicket ticket) {
        Map<String, Object> snapshot = new java.util.LinkedHashMap<>();
        snapshot.put("title", ticket.getSubject());
        snapshot.put("appeal", ticket.isAppeal());
        snapshot.put("handle", ticket.getUser().getDistinctName());
        snapshot.put("userId", ticket.getUser().getId());
        return snapshot;
    }

    // ---------- internals ----------

    private void lockAndCheckLimits(User user, LocalDateTime now) {
        // Serialises the user's requests, so the counts below hold under concurrency.
        em.lock(user, LockModeType.PESSIMISTIC_WRITE);
        checkLimits(user, now);
    }

    private void checkLimits(User user, LocalDateTime now) {
        long notClosed = em.createQuery("SELECT COUNT(t) FROM SupportTicket t WHERE t.user.id = :user "
                        + "AND t.status <> :closed", Long.class)
                .setParameter("user", user.getId())
                .setParameter("closed", TicketStatus.CLOSED)
                .getSingleResult();
        if (notClosed >= MAX_NOT_CLOSED) {
            throw fail(Response.Status.CONFLICT, "too_many_open_tickets", "Close one of your tickets first");
        }
        long recent = em.createQuery("SELECT COUNT(t) FROM SupportTicket t WHERE t.user.id = :user "
                        + "AND t.createdAt > :since", Long.class)
                .setParameter("user", user.getId())
                .setParameter("since", now.minus(LIMIT_WINDOW))
                .getSingleResult();
        if (recent >= DAILY_LIMIT) {
            throw fail(Response.Status.TOO_MANY_REQUESTS, "too_many_tickets", "You have opened too many tickets today");
        }
    }

    private TicketDetail detail(SupportTicket ticket, boolean forAdmins) {
        List<MessageView> conversation = em.createQuery("SELECT m FROM SupportMessage m WHERE m.ticket.id = :ticket "
                        + "ORDER BY m.id", SupportMessage.class)
                .setParameter("ticket", ticket.getId())
                .getResultStream()
                .map(m -> new MessageView(m.getId(), m.getAuthor() == SupportMessage.Author.TEAM,
                        forAdmins ? enc(m.getAdminUsername()) : null, enc(m.getBody()), m.getCreatedAt()))
                .toList();
        boolean canWrite = ticket.getStatus() != TicketStatus.CLOSED && ticket.getMessageCount() < SupportTicket.MAX_MESSAGES;
        return new TicketDetail(ticket.getId(), ticket.getCategory(), enc(ticket.getSubject()), ticket.getStatus(),
                canWrite, ticket.getMessageCount(), SupportTicket.MAX_MESSAGES, ticket.getCreatedAt(),
                ticket.getLastActivityAt(), ticket.getClosedAt(), conversation);
    }

    private static TicketSummary summary(SupportTicket t) {
        return new TicketSummary(t.getId(), t.getCategory(), enc(t.getSubject()), t.getStatus(), t.getMessageCount(),
                t.getCreatedAt(), t.getLastActivityAt());
    }

    /** Names the ticket by its subject or as an appeal; never contains the reply or an admin's name. */
    private void notify(SupportTicket ticket, SystemNotificationType type, String key, String englishStart) {
        String subject = ticket.getSubject() == null ? null : shorten(ticket.getSubject());
        String text = subject == null ? englishStart + " your appeal." : englishStart + " your ticket \"" + subject + "\".";
        String messageKey = "notifications.system.support." + key + (subject == null ? "Appeal" : "");
        Map<String, String> params = subject == null ? Notification.params("ticket", String.valueOf(ticket.getId()))
                : Notification.params("subject", subject, "ticket", String.valueOf(ticket.getId()));
        notifications.createSystemNotification(ticket.getUser(), type, text, messageKey, params);
    }

    private static String shorten(String value) {
        return value.length() > NOTIFICATION_SUBJECT_MAX ? value.substring(0, NOTIFICATION_SUBJECT_MAX - 1) + "…" : value;
    }

    private static String enc(String value) {
        return value == null ? null : Encode.forHtml(value);
    }

    private static WebApplicationException notFound() {
        return fail(Response.Status.NOT_FOUND, "not_found", "This ticket is not available");
    }

    static WebApplicationException fail(Response.Status status, String code, String message) {
        return new WebApplicationException(Response.status(status).type(MediaType.APPLICATION_JSON_TYPE)
                .header("Cache-Control", "no-store")
                .entity(at.htl.validation.ApiError.of(code, message)).build());
    }
}
