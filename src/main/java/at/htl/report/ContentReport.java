package at.htl.report;

import at.htl.user.User;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.LocalDateTime;

/**
 * A user's report about a user, party or photo. The target is referenced by type and ID without a foreign key,
 * so the report and its snapshot survive when the target is deleted. Admins are stored by token subject and
 * username because they have no PartyHub user row.
 */
@Entity
@Table(name = "content_report", indexes = {
        @Index(name = "content_report_target_status_idx", columnList = "target_type, target_id, status"),
        @Index(name = "content_report_reporter_time_idx", columnList = "reporter_id, created_at")
})
public class ContentReport {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_type", nullable = false, length = 16)
    ReportTargetType targetType;

    @Column(name = "target_id", nullable = false)
    Long targetId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "reporter_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    User reporter;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 40)
    ReportCategory category;

    @Column(name = "text", length = 500)
    String text;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 16)
    ReportStatus status = ReportStatus.OPEN;

    /** Display name of the target when reported: a user's handle, a party's title, a photo's party title. */
    @Column(name = "snapshot_label", nullable = false)
    String snapshotLabel;

    /** Secondary display data: display name, host handle or uploader handle. */
    @Column(name = "snapshot_context")
    String snapshotContext;

    @Column(name = "created_at", nullable = false)
    LocalDateTime createdAt;

    @Column(name = "review_started_at")
    LocalDateTime reviewStartedAt;

    @Column(name = "review_started_by")
    String reviewStartedBy;

    @Column(name = "review_started_by_name")
    String reviewStartedByName;

    @Column(name = "resolved_at")
    LocalDateTime resolvedAt;

    @Column(name = "resolved_by")
    String resolvedBy;

    @Column(name = "resolved_by_name")
    String resolvedByName;

    @Column(name = "resolution_note", length = 1000)
    String resolutionNote;

    /** Set by an admin for the reports pending at that moment; null: the priority of the category. */
    @Enumerated(EnumType.STRING)
    @Column(name = "priority_override", length = 16)
    ReportPriority priorityOverride;

    protected ContentReport() {
    }

    ContentReport(User reporter, ReportTargetType targetType, long targetId, ReportCategory category, String text,
                  String snapshotLabel, String snapshotContext, LocalDateTime createdAt) {
        this.reporter = reporter;
        this.targetType = targetType;
        this.targetId = targetId;
        this.category = category;
        this.text = text;
        this.snapshotLabel = snapshotLabel;
        this.snapshotContext = snapshotContext;
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public ReportTargetType getTargetType() { return targetType; }
    public Long getTargetId() { return targetId; }
    public User getReporter() { return reporter; }
    public ReportCategory getCategory() { return category; }
    public String getText() { return text; }
    public ReportStatus getStatus() { return status; }
    public String getSnapshotLabel() { return snapshotLabel; }
    public String getSnapshotContext() { return snapshotContext; }
    public LocalDateTime getCreatedAt() { return createdAt; }
    public LocalDateTime getReviewStartedAt() { return reviewStartedAt; }
    public String getReviewStartedByName() { return reviewStartedByName; }
    public LocalDateTime getResolvedAt() { return resolvedAt; }
    public String getResolvedByName() { return resolvedByName; }
    public String getResolutionNote() { return resolutionNote; }

    ReportPriority priority() {
        return priorityOverride != null ? priorityOverride : category.priority();
    }

    void startReview(String adminSubject, String adminName, LocalDateTime at) {
        status = ReportStatus.IN_REVIEW;
        reviewStartedBy = adminSubject;
        reviewStartedByName = adminName;
        reviewStartedAt = at;
    }

    void resolve(ReportStatus outcome, String note, String adminSubject, String adminName, LocalDateTime at) {
        status = outcome;
        resolutionNote = note;
        resolvedBy = adminSubject;
        resolvedByName = adminName;
        resolvedAt = at;
    }
}
