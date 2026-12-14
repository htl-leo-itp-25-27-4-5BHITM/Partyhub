package at.htl.report;

import at.htl.media.Media;
import at.htl.notification.NotificationRepository;
import at.htl.notification.SystemNotificationType;
import at.htl.party.Party;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import org.owasp.encoder.Encode;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * The admins' report queue. Reports are grouped by target; reviewing and resolving act on all pending reports of a
 * target at once. Output text is HTML-encoded. Reporters receive feedback, never the internal note.
 */
@ApplicationScoped
public class ReportReviewService {

    static final List<ReportStatus> PENDING = List.of(ReportStatus.OPEN, ReportStatus.IN_REVIEW);
    static final int FEEDBACK_LABEL_MAX = 80;

    public record QueueEntry(ReportTargetType targetType, long targetId, String label, String context,
                             boolean targetExists, long reports, boolean inReview,
                             Map<ReportCategory, Long> categories, LocalDateTime oldest, LocalDateTime newest) {}

    public record QueuePage(int page, int size, long total, List<QueueEntry> items) {}

    public record ReportView(long id, ReportCategory category, String categoryLabel, String text, String reporterHandle,
                             LocalDateTime createdAt, ReportStatus status, String reviewStartedBy,
                             LocalDateTime resolvedAt, String resolvedBy, String resolutionNote) {}

    public record TargetDetail(ReportTargetType targetType, long targetId, String label, String context,
                               boolean targetExists, long pending, List<ReportView> reports) {}

    @Inject
    EntityManager em;

    @Inject
    NotificationRepository notificationRepository;

    // ---------- queue ----------

    /** Targets with pending reports: most reports first, then the oldest report first. */
    public QueuePage queue(ReportTargetType type, ReportStatus status, int page, int size) {
        List<ReportStatus> statuses = status == null ? PENDING : List.of(status);
        String where = " WHERE r.status IN :statuses" + (type == null ? "" : " AND r.targetType = :type");
        String group = " GROUP BY r.targetType, r.targetId";

        var count = em.createQuery("SELECT r.targetType, r.targetId FROM ContentReport r" + where + group, Object[].class)
                .setParameter("statuses", statuses);
        var rows = em.createQuery("SELECT r.targetType, r.targetId, COUNT(r) AS reports, MIN(r.createdAt) AS oldest, "
                        + "MAX(r.createdAt) FROM ContentReport r" + where + group
                        + " ORDER BY reports DESC, oldest ASC, r.targetType, r.targetId", Object[].class)
                .setParameter("statuses", statuses);
        if (type != null) {
            count.setParameter("type", type);
            rows.setParameter("type", type);
        }
        long total = count.getResultList().size();

        List<QueueEntry> items = new ArrayList<>();
        for (Object[] row : rows.setFirstResult(page * size).setMaxResults(size).getResultList()) {
            ReportTargetType targetType = (ReportTargetType) row[0];
            long targetId = (Long) row[1];
            List<ContentReport> reports = pendingReports(targetType, targetId);
            Map<ReportCategory, Long> categories = new EnumMap<>(ReportCategory.class);
            reports.forEach(r -> categories.merge(r.getCategory(), 1L, Long::sum));
            ContentReport newest = reports.get(0);
            items.add(new QueueEntry(targetType, targetId, enc(newest.getSnapshotLabel()), enc(newest.getSnapshotContext()),
                    targetExists(targetType, targetId), ((Number) row[2]).longValue(),
                    reports.stream().anyMatch(r -> r.getStatus() == ReportStatus.IN_REVIEW),
                    categories, (LocalDateTime) row[3], (LocalDateTime) row[4]));
        }
        return new QueuePage(page, size, total, items);
    }

    /** All reports about a target, newest first, or empty when it was never reported. */
    public Optional<TargetDetail> detail(ReportTargetType type, long targetId) {
        List<ContentReport> reports = em.createQuery("SELECT r FROM ContentReport r JOIN FETCH r.reporter "
                        + "WHERE r.targetType = :type AND r.targetId = :target ORDER BY r.createdAt DESC, r.id DESC",
                        ContentReport.class)
                .setParameter("type", type).setParameter("target", targetId)
                .getResultList();
        if (reports.isEmpty()) {
            return Optional.empty();
        }
        ContentReport newest = reports.get(0);
        long pending = reports.stream().filter(r -> r.getStatus().isPending()).count();
        return Optional.of(new TargetDetail(type, targetId, enc(newest.getSnapshotLabel()), enc(newest.getSnapshotContext()),
                targetExists(type, targetId), pending, reports.stream().map(ReportReviewService::view).toList()));
    }

    /** The reported target's display data from its newest report, unencoded, for the audit log. */
    public Map<String, Object> snapshot(ReportTargetType type, long targetId) {
        Map<String, Object> snapshot = new java.util.LinkedHashMap<>();
        em.createQuery("SELECT r FROM ContentReport r WHERE r.targetType = :type AND r.targetId = :target "
                        + "ORDER BY r.createdAt DESC, r.id DESC", ContentReport.class)
                .setParameter("type", type).setParameter("target", targetId)
                .setMaxResults(1).getResultStream().findFirst()
                .ifPresent(r -> {
                    snapshot.put("label", r.getSnapshotLabel());
                    snapshot.put("context", r.getSnapshotContext());
                });
        return snapshot;
    }

    // ---------- review ----------

    /** Moves the target's open reports to IN_REVIEW. Returns the number of reports now in review, 0 if none pending. */
    public int startReview(ReportTargetType type, long targetId, String adminSubject, String adminName, LocalDateTime now) {
        List<ContentReport> pending = pendingReports(type, targetId);
        pending.stream()
                .filter(r -> r.getStatus() == ReportStatus.OPEN)
                .forEach(r -> r.startReview(adminSubject, adminName, now));
        return pending.size();
    }

    /**
     * Resolves every pending report of the target and sends each reporter one feedback notification, in the caller's
     * transaction. Returns the number of resolved reports; 0 means there was nothing to resolve.
     */
    public int resolve(ReportTargetType type, long targetId, ReportStatus outcome, String note,
                       String adminSubject, String adminName, LocalDateTime now) {
        if (outcome == null || outcome.isPending()) {
            throw new IllegalArgumentException("Outcome must be DISMISSED or ACTION_TAKEN");
        }
        List<ContentReport> pending = pendingReports(type, targetId);
        for (ContentReport report : pending) {
            report.resolve(outcome, note, adminSubject, adminName, now);
            notificationRepository.createSystemNotification(report.getReporter(), SystemNotificationType.REPORT_REVIEWED,
                    feedback(report, outcome), feedbackKey(report, outcome),
                    at.htl.notification.Notification.params("label", feedbackLabel(report)));
        }
        return pending.size();
    }

    /** The reporter's feedback. Names only the target as reported; never the note, the action or other reporters. */
    static String feedback(ContentReport report, ReportStatus outcome) {
        String label = feedbackLabel(report);
        String what = switch (report.getTargetType()) {
            case USER -> "the user @" + label;
            case PARTY -> "the party \"" + label + "\"";
            case MEDIA -> "a photo in \"" + label + "\"";
        };
        String result = outcome == ReportStatus.ACTION_TAKEN
                ? "We reviewed it and took action."
                : "We reviewed it and found no violation of our rules.";
        return "Thanks for reporting " + what + ". " + result;
    }

    /** notifications.system.reportReviewed.<user|party|media>.<actionTaken|noViolation> */
    static String feedbackKey(ContentReport report, ReportStatus outcome) {
        return "notifications.system.reportReviewed." + report.getTargetType().name().toLowerCase(java.util.Locale.ROOT)
                + (outcome == ReportStatus.ACTION_TAKEN ? ".actionTaken" : ".noViolation");
    }

    private static String feedbackLabel(ContentReport report) {
        String label = report.getSnapshotLabel();
        return label.length() > FEEDBACK_LABEL_MAX ? label.substring(0, FEEDBACK_LABEL_MAX - 1) + "…" : label;
    }

    // ---------- helpers ----------

    private List<ContentReport> pendingReports(ReportTargetType type, long targetId) {
        return em.createQuery("SELECT r FROM ContentReport r JOIN FETCH r.reporter WHERE r.targetType = :type "
                        + "AND r.targetId = :target AND r.status IN :pending ORDER BY r.createdAt DESC, r.id DESC",
                        ContentReport.class)
                .setParameter("type", type).setParameter("target", targetId).setParameter("pending", PENDING)
                .getResultList();
    }

    private boolean targetExists(ReportTargetType type, long id) {
        Class<?> entity = switch (type) {
            case USER -> User.class;
            case PARTY -> Party.class;
            case MEDIA -> Media.class;
        };
        return em.find(entity, id) != null;
    }

    private static ReportView view(ContentReport r) {
        return new ReportView(r.getId(), r.getCategory(), r.getCategory().label(), enc(r.getText()),
                enc(r.getReporter().getDistinctName()), r.getCreatedAt(), r.getStatus(), enc(r.getReviewStartedByName()),
                r.getResolvedAt(), enc(r.getResolvedByName()), enc(r.getResolutionNote()));
    }

    private static String enc(String value) {
        return value == null ? null : Encode.forHtml(value);
    }
}
