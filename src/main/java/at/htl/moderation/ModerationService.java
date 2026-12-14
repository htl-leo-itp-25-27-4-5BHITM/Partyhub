package at.htl.moderation;

import at.htl.admin.AdminIdentity;
import at.htl.live.UserChanged;
import at.htl.media.Media;
import at.htl.media.MediaRepository;
import at.htl.notification.NotificationRepository;
import at.htl.notification.OutOfAppNotificationService;
import at.htl.notification.SystemNotificationType;
import at.htl.party.Party;
import at.htl.party.PartyRepository;
import at.htl.report.ReportCategory;
import at.htl.report.ReportReviewService;
import at.htl.report.ReportStatus;
import at.htl.report.ReportTargetType;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Status;
import jakarta.transaction.Synchronization;
import jakarta.transaction.TransactionSynchronizationRegistry;
import jakarta.ws.rs.WebApplicationException;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.jboss.logging.Logger;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Admin moderation: suspensions, party cancellation and photo removal. Every public method must run inside a
 * transaction; each records one audit entry in it, so a failed audit write undoes the action.
 */
@ApplicationScoped
public class ModerationService {

    private static final Logger LOG = Logger.getLogger(ModerationService.class);

    /** A party without an end time counts as running for this long after its start. */
    public static final int ASSUMED_PARTY_HOURS = 12;

    public record CanceledParty(long id, String title, LocalDateTime startsAt, int notified) {}

    public record SuspensionResult(long suspensionId, SuspensionDuration duration, String durationLabel, LocalDateTime endsAt,
                                   List<CanceledParty> canceledParties, int resolvedReports, String keycloak) {}

    public record Preview(int parties, int people, List<String> partyTitles) {}

    @Inject EntityManager em;
    @Inject SuspensionRepository suspensions;
    @Inject PartyRepository partyRepository;
    @Inject MediaRepository mediaRepository;
    @Inject NotificationRepository notificationRepository;
    @Inject OutOfAppNotificationService mail;
    @Inject at.htl.i18n.ServerMessages messages;
    @Inject ReportReviewService reports;
    @Inject AdminAuditLog audit;
    @Inject AdminIdentity admin;
    @Inject KeycloakAccountService keycloak;
    @Inject TransactionSynchronizationRegistry transactionRegistry;
    @Inject Event<UserChanged> userChanged;

    // ---------- suspensions ----------

    public SuspensionResult suspend(long userId, ModerationRequests.Suspend request, LocalDateTime now) {
        requireCategory(request.category(), ReportTargetType.USER);
        SuspensionLength length = request.length();
        User user = lockedUser(userId);
        if (suspensions.active(userId, now).isPresent()) {
            throw fail(Response.Status.CONFLICT, "already_suspended", "This user is already suspended; change the existing suspension");
        }
        UserSuspension suspension = new UserSuspension(user, now, length, request.category(),
                ModerationRequests.clean(request.userMessage()), ModerationRequests.clean(request.internalNote()),
                admin.subject(), admin.username());
        em.persist(suspension);
        em.flush();

        List<CanceledParty> canceled = cancelPartiesDuring(user, suspension.getEndsAt(), now);
        int resolved = resolveReports(ReportTargetType.USER, userId, now);
        userChanged.fire(new UserChanged(userId, UserChanged.SUSPENDED));
        at.htl.i18n.ServerMessages.Texts texts = messages.forUser(user, Map.of());
        afterCommit(() -> mail.sendSuspensionNotice(user, texts.get("mail.suspension.subject"), suspensionMail(texts, suspension)));
        String keycloakResult = length.isPermanent() ? disableInKeycloak(user) : "NOT_NEEDED";

        audit.record(new AdminAuditLog.Entry(AdminAction.Type.SUSPEND_USER, ReportTargetType.USER, userId, userSnapshot(user),
                request.category(), suspension.getUserMessage(), suspension.getInternalNote(),
                affected(suspension, canceled, resolved, keycloakResult)), now);
        return result(suspension, canceled, resolved, keycloakResult);
    }

    public SuspensionResult change(long userId, ModerationRequests.ChangeSuspension request, LocalDateTime now) {
        SuspensionLength length = request.length();
        User user = lockedUser(userId);
        UserSuspension suspension = activeOrFail(userId, now);
        requireFutureEnd(length, suspension, now);
        SuspensionLength before = suspension.getLength();
        LocalDateTime oldEnd = suspension.getEndsAt();
        suspension.changeLength(length);
        LocalDateTime newEnd = suspension.getEndsAt();

        // Extending applies the cancellation rule again; shortening cancels nothing and restores nothing.
        boolean extended = oldEnd != null && (newEnd == null || newEnd.isAfter(oldEnd));
        List<CanceledParty> canceled = extended ? cancelPartiesDuring(user, newEnd, now) : List.of();

        String keycloakResult = "NOT_NEEDED";
        if (!before.isPermanent() && length.isPermanent()) {
            keycloakResult = disableInKeycloak(user);
        } else if (before.isPermanent() && !length.isPermanent()) {
            keycloakResult = enableInKeycloak(user);
        }
        Map<String, Object> affected = affected(suspension, canceled, 0, keycloakResult);
        affected.put("previousDuration", before.duration().name());
        putCustom(affected, "previousCustomAmount", "previousCustomUnit", before);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.CHANGE_SUSPENSION, ReportTargetType.USER, userId,
                userSnapshot(user), suspension.getCategory(), null, ModerationRequests.clean(request.internalNote()), affected), now);
        return result(suspension, canceled, 0, keycloakResult);
    }

    public SuspensionResult lift(long userId, ModerationRequests.Lift request, LocalDateTime now) {
        User user = lockedUser(userId);
        UserSuspension suspension = activeOrFail(userId, now);
        String note = ModerationRequests.clean(request == null ? null : request.internalNote());
        suspension.lift(now, admin.subject(), admin.username(), note);
        String keycloakResult = suspension.getLength().isPermanent() ? enableInKeycloak(user) : "NOT_NEEDED";
        Map<String, Object> affected = new LinkedHashMap<>();
        affected.put("suspensionId", suspension.getId());
        affected.put("keycloak", keycloakResult);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.LIFT_SUSPENSION, ReportTargetType.USER, userId,
                userSnapshot(user), suspension.getCategory(), null, note, affected), now);
        return result(suspension, List.of(), 0, keycloakResult);
    }

    /** What suspending (or changing to) {@code length} would cancel, for the admin's confirmation. */
    public Preview suspensionPreview(long userId, SuspensionLength length, LocalDateTime now) {
        User user = existingUser(userId);
        var active = suspensions.active(userId, now);
        active.ifPresent(suspension -> requireFutureEnd(length, suspension, now));
        LocalDateTime start = active.map(UserSuspension::getStartsAt).orElse(now);
        List<Party> parties = partiesToCancel(user, length.endsAt(start), now);
        return preview(parties);
    }

    /** Parties of the host that have not ended and start before {@code endsAt} (all of them when permanent). */
    List<Party> partiesToCancel(User host, LocalDateTime endsAt, LocalDateTime now) {
        var query = em.createQuery("SELECT p FROM Party p WHERE p.host_user.id = :host "
                        + "AND ((p.time_end IS NOT NULL AND p.time_end > :now) "
                        + "  OR (p.time_end IS NULL AND p.time_start > :assumedEnd)) "
                        + (endsAt == null ? "" : "AND p.time_start < :endsAt ")
                        + "ORDER BY p.time_start, p.id", Party.class)
                .setParameter("host", host.getId())
                .setParameter("now", now)
                .setParameter("assumedEnd", now.minusHours(ASSUMED_PARTY_HOURS));
        if (endsAt != null) {
            query.setParameter("endsAt", endsAt);
        }
        return query.getResultList();
    }

    private List<CanceledParty> cancelPartiesDuring(User host, LocalDateTime endsAt, LocalDateTime now) {
        List<CanceledParty> canceled = new ArrayList<>();
        for (Party party : partiesToCancel(host, endsAt, now)) {
            long id = party.getId();
            String title = party.getTitle();
            LocalDateTime startsAt = party.getTime_start();
            resolveReports(ReportTargetType.PARTY, id, now);
            // Guests are not told why: the host's suspension stays private.
            int notified = partyRepository.removeAsPartyHub(party, SystemNotificationType.PARTY_CANCELED_HOST_UNAVAILABLE,
                    "The party \"" + title + "\" was canceled.", "notifications.system.partyCanceledHostUnavailable",
                    at.htl.notification.Notification.params("party", title));
            canceled.add(new CanceledParty(id, title, startsAt, notified));
        }
        em.flush();
        return canceled;
    }

    // ---------- parties ----------

    public Map<String, Object> cancelParty(long partyId, ModerationRequests.CancelParty request, LocalDateTime now) {
        requireCategory(request.category(), ReportTargetType.PARTY);
        Party party = em.find(Party.class, partyId);
        if (party == null) {
            throw fail(Response.Status.NOT_FOUND, "not_found", "Party not found");
        }
        String message = ModerationRequests.clean(request.userMessage());
        String reason = " Reason: " + request.category().label() + "." + (message == null ? "" : " " + message);
        Map<String, Object> snapshot = partySnapshot(party);
        int resolved = resolveReports(ReportTargetType.PARTY, partyId, now);
        User host = party.getHost_user();
        if (host != null) {
            // The admin's message is user text: shown as is after the translated sentence.
            notificationRepository.createSystemNotification(host, SystemNotificationType.PARTY_CANCELED_BY_ADMIN,
                    "PartyHub canceled your party \"" + party.getTitle() + "\"." + reason,
                    "notifications.system.partyCanceledByAdmin.host", at.htl.notification.Notification.params(
                            "party", party.getTitle(), "category", request.category().name(), "adminMessage", message));
        }
        int notified = partyRepository.removeAsPartyHub(party, SystemNotificationType.PARTY_CANCELED_BY_ADMIN,
                "The party \"" + party.getTitle() + "\" was canceled by PartyHub." + reason,
                "notifications.system.partyCanceledByAdmin.guest", at.htl.notification.Notification.params(
                        "party", party.getTitle(), "category", request.category().name(), "adminMessage", message));
        em.flush();

        Map<String, Object> affected = new LinkedHashMap<>();
        affected.put("notified", notified + (host != null ? 1 : 0));
        affected.put("resolvedReports", resolved);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.CANCEL_PARTY, ReportTargetType.PARTY, partyId, snapshot,
                request.category(), message, ModerationRequests.clean(request.internalNote()), affected), now);
        return affected;
    }

    public Preview cancelPreview(long partyId) {
        Party party = em.find(Party.class, partyId);
        if (party == null) {
            throw fail(Response.Status.NOT_FOUND, "not_found", "Party not found");
        }
        Preview guests = preview(List.of(party));
        return new Preview(1, guests.people() + (party.getHost_user() != null ? 1 : 0), guests.partyTitles());
    }

    // ---------- photos ----------

    public Map<String, Object> removeMedia(long mediaId, ModerationRequests.RemoveMedia request, LocalDateTime now) {
        requireCategory(request.category(), ReportTargetType.MEDIA);
        Media media = em.find(Media.class, mediaId);
        if (media == null) {
            throw fail(Response.Status.NOT_FOUND, "not_found", "Photo not found");
        }
        String partyTitle = media.getParty().getTitle();
        User uploader = media.getUser();
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("partyId", media.getParty().getId());
        snapshot.put("partyTitle", partyTitle);
        snapshot.put("uploaderHandle", uploader == null ? null : uploader.getDistinctName());
        snapshot.put("uploadedAt", media.getUploadedAt() == null ? null : media.getUploadedAt().toString());

        int resolved = resolveReports(ReportTargetType.MEDIA, mediaId, now);
        mediaRepository.remove(media);
        if (uploader != null) {
            notificationRepository.createSystemNotification(uploader, SystemNotificationType.MEDIA_REMOVED_BY_ADMIN,
                    "An admin removed your photo in \"" + partyTitle + "\". Reason: " + request.category().label() + ".",
                    "notifications.system.mediaRemoved", at.htl.notification.Notification.params(
                            "party", partyTitle, "category", request.category().name()));
        }
        Map<String, Object> affected = new LinkedHashMap<>();
        affected.put("uploaderNotified", uploader != null);
        affected.put("resolvedReports", resolved);
        audit.record(new AdminAuditLog.Entry(AdminAction.Type.DELETE_MEDIA, ReportTargetType.MEDIA, mediaId, snapshot,
                request.category(), null, ModerationRequests.clean(request.internalNote()), affected), now);
        return affected;
    }

    // ---------- helpers ----------

    private int resolveReports(ReportTargetType type, long id, LocalDateTime now) {
        return reports.resolve(type, id, ReportStatus.ACTION_TAKEN, null, admin.subject(), admin.username(), now);
    }

    private Preview preview(List<Party> parties) {
        java.util.Set<Long> people = new java.util.HashSet<>();
        parties.forEach(p -> partyRepository.cancellationRecipients(p).forEach(u -> people.add(u.getId())));
        return new Preview(parties.size(), people.size(), parties.stream().map(Party::getTitle).toList());
    }

    private User existingUser(long userId) {
        User user = em.find(User.class, userId);
        if (user == null) {
            throw fail(Response.Status.NOT_FOUND, "not_found", "User not found");
        }
        return user;
    }

    /** Serialises moderation of one user, so two admins cannot create two active suspensions. */
    private User lockedUser(long userId) {
        User user = existingUser(userId);
        em.lock(user, LockModeType.PESSIMISTIC_WRITE);
        return user;
    }

    private UserSuspension activeOrFail(long userId, LocalDateTime now) {
        return suspensions.active(userId, now)
                .orElseThrow(() -> fail(Response.Status.CONFLICT, "not_suspended", "This user is not suspended"));
    }

    /** Lengths count from the original start, so a short one may already be over; that would be a hidden lift. */
    private static void requireFutureEnd(SuspensionLength length, UserSuspension suspension, LocalDateTime now) {
        LocalDateTime end = length.endsAt(suspension.getStartsAt());
        if (end != null && !end.isAfter(now)) {
            throw fail(Response.Status.BAD_REQUEST, "suspension_already_over",
                    "Counted from the start, this length is already over. Lift the suspension instead.");
        }
    }

    private static SuspensionResult result(UserSuspension s, List<CanceledParty> canceled, int resolved, String keycloakResult) {
        return new SuspensionResult(s.getId(), s.getLength().duration(), s.getLength().label(), s.getEndsAt(),
                canceled, resolved, keycloakResult);
    }

    private static void requireCategory(ReportCategory category, ReportTargetType target) {
        if (!category.fits(target)) {
            throw fail(Response.Status.BAD_REQUEST, "invalid_input", "This category does not fit the target");
        }
    }

    /** Last step of the transaction. A Keycloak failure keeps the suspension: the backend enforces it anyway. */
    private String disableInKeycloak(User user) {
        if (user.getKeycloakId() == null) return "NO_ACCOUNT";
        try {
            keycloak.setEnabled(user.getKeycloakId(), false);
            keycloak.logoutSessions(user.getKeycloakId());
            return "DISABLED";
        } catch (RuntimeException e) {
            LOG.warnf("Could not disable Keycloak account of user %d: %s", user.getId(), e.getMessage());
            return "FAILED";
        }
    }

    private String enableInKeycloak(User user) {
        if (user.getKeycloakId() == null) return "NO_ACCOUNT";
        try {
            keycloak.setEnabled(user.getKeycloakId(), true);
            return "ENABLED";
        } catch (RuntimeException e) {
            LOG.warnf("Could not enable Keycloak account of user %d: %s", user.getId(), e.getMessage());
            return "FAILED";
        }
    }

    private void afterCommit(Runnable action) {
        transactionRegistry.registerInterposedSynchronization(new Synchronization() {
            @Override
            public void beforeCompletion() {
            }

            @Override
            public void afterCompletion(int status) {
                if (status == Status.STATUS_COMMITTED) {
                    try {
                        action.run();
                    } catch (RuntimeException e) {
                        LOG.warnf("Moderation follow-up failed: %s", e.getMessage());
                    }
                }
            }
        });
    }

    /** "7 days" or "5 minutes" in the language of `t`. */
    private static String lengthText(at.htl.i18n.ServerMessages.Texts t, SuspensionLength length) {
        if (length.duration() != SuspensionDuration.CUSTOM) {
            return t.label("enum.suspensionDuration", length.duration());
        }
        String form = length.amount() == 1 ? ".one" : ".other";
        return t.format("enum.suspensionCustom." + length.unit().name() + form, Map.of("amount", length.amount()));
    }

    /** The suspension notice in the language of `t`; the end date uses that language's format. */
    static String suspensionMail(at.htl.i18n.ServerMessages.Texts t, UserSuspension s) {
        StringBuilder text = new StringBuilder(t.format("mail.suspension.intro",
                Map.of("duration", lengthText(t, s.getLength()))))
                .append("\n\n").append(t.format("mail.suspension.reason",
                        Map.of("category", t.label("enum.reportCategory", s.getCategory())))).append('\n');
        if (s.getUserMessage() != null) {
            text.append(t.format("mail.suspension.adminMessage", Map.of("message", s.getUserMessage()))).append('\n');
        }
        if (s.getEndsAt() == null) {
            text.append(t.get("mail.suspension.noEnd")).append('\n');
        } else {
            DateTimeFormatter format = DateTimeFormatter.ofLocalizedDateTime(java.time.format.FormatStyle.MEDIUM,
                    java.time.format.FormatStyle.SHORT).withLocale(java.util.Locale.forLanguageTag(t.getLocale()));
            text.append(t.format("mail.suspension.endsAt", Map.of("endsAt", format.format(s.getEndsAt())))).append('\n');
        }
        return text.toString();
    }

    private static Map<String, Object> userSnapshot(User user) {
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("handle", user.getDistinctName());
        snapshot.put("displayName", user.getDisplayName());
        return snapshot;
    }

    private static Map<String, Object> partySnapshot(Party party) {
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("title", party.getTitle());
        snapshot.put("hostHandle", party.getHost_user() == null ? null : party.getHost_user().getDistinctName());
        snapshot.put("startsAt", party.getTime_start() == null ? null : party.getTime_start().toString());
        snapshot.put("visibility", party.getVisibility());
        snapshot.put("guests", party.getUsers() == null ? 0 : party.getUsers().size());
        return snapshot;
    }

    private static Map<String, Object> affected(UserSuspension s, List<CanceledParty> canceled, int resolved, String keycloakResult) {
        Map<String, Object> affected = new LinkedHashMap<>();
        affected.put("suspensionId", s.getId());
        affected.put("duration", s.getLength().duration().name());
        putCustom(affected, "customAmount", "customUnit", s.getLength());
        affected.put("endsAt", s.getEndsAt() == null ? null : s.getEndsAt().toString());
        affected.put("canceledParties", canceled.stream().map(c -> {
            Map<String, Object> party = new LinkedHashMap<>();
            party.put("id", c.id());
            party.put("title", c.title());
            party.put("startsAt", c.startsAt() == null ? null : c.startsAt().toString());
            party.put("notified", c.notified());
            return party;
        }).toList());
        affected.put("resolvedReports", resolved);
        affected.put("keycloak", keycloakResult);
        return affected;
    }

    private static void putCustom(Map<String, Object> target, String amountKey, String unitKey, SuspensionLength length) {
        if (length.duration() == SuspensionDuration.CUSTOM) {
            target.put(amountKey, length.amount());
            target.put(unitKey, length.unit().name());
        }
    }

    static WebApplicationException fail(Response.Status status, String code, String message) {
        return new WebApplicationException(Response.status(status).type(MediaType.APPLICATION_JSON_TYPE)
                .entity(at.htl.validation.ApiError.of(code, message)).build());
    }
}
