package at.htl.moderation;

import at.htl.report.ReportCategory;
import at.htl.user.User;
import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.LocalDateTime;

/**
 * One suspension of a party user. It is active while it is not lifted and its end (if any) lies in the future, so
 * expiry needs no job. Rows are kept as the user's suspension history.
 */
@Entity
@Table(name = "user_suspension", indexes = @Index(name = "user_suspension_user_idx", columnList = "user_id, lifted_at, ends_at"))
public class UserSuspension {

    /** JPQL condition for an active suspension {@code s} at the parameter {@code :suspensionNow}. */
    public static final String ACTIVE = "s.liftedAt IS NULL AND (s.endsAt IS NULL OR s.endsAt > :suspensionNow)";

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    User user;

    @Column(name = "starts_at", nullable = false)
    LocalDateTime startsAt;

    @Column(name = "ends_at")
    LocalDateTime endsAt;

    @Enumerated(EnumType.STRING)
    @Column(name = "duration", nullable = false, length = 16)
    SuspensionDuration duration;

    /** Set exactly when the duration is {@link SuspensionDuration#CUSTOM}. */
    @Column(name = "custom_amount")
    Integer customAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "custom_unit", length = 16)
    SuspensionLength.Unit customUnit;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", nullable = false, length = 40)
    ReportCategory category;

    @Column(name = "user_message", length = 500)
    String userMessage;

    @Column(name = "internal_note", length = 1000)
    String internalNote;

    @Column(name = "created_by", nullable = false)
    String createdBy;

    @Column(name = "created_by_name", nullable = false)
    String createdByName;

    @Column(name = "lifted_at")
    LocalDateTime liftedAt;

    @Column(name = "lifted_by")
    String liftedBy;

    @Column(name = "lifted_by_name")
    String liftedByName;

    @Column(name = "lift_note", length = 1000)
    String liftNote;

    protected UserSuspension() {
    }

    UserSuspension(User user, LocalDateTime startsAt, SuspensionLength length, ReportCategory category,
                   String userMessage, String internalNote, String createdBy, String createdByName) {
        this.user = user;
        this.startsAt = startsAt;
        changeLength(length);
        this.category = category;
        this.userMessage = userMessage;
        this.internalNote = internalNote;
        this.createdBy = createdBy;
        this.createdByName = createdByName;
    }

    public Long getId() { return id; }
    public User getUser() { return user; }
    public LocalDateTime getStartsAt() { return startsAt; }
    public LocalDateTime getEndsAt() { return endsAt; }
    public SuspensionLength getLength() { return new SuspensionLength(duration, customAmount, customUnit); }
    public ReportCategory getCategory() { return category; }
    public String getUserMessage() { return userMessage; }
    public String getInternalNote() { return internalNote; }
    public String getCreatedByName() { return createdByName; }
    public LocalDateTime getLiftedAt() { return liftedAt; }
    public String getLiftedByName() { return liftedByName; }
    public String getLiftNote() { return liftNote; }

    public boolean isActive(LocalDateTime now) {
        return liftedAt == null && (endsAt == null || endsAt.isAfter(now));
    }

    /** A new length, counted from the original start. */
    final void changeLength(SuspensionLength length) {
        endsAt = length.endsAt(startsAt);
        duration = length.duration();
        customAmount = length.amount();
        customUnit = length.unit();
    }

    void lift(LocalDateTime at, String adminSubject, String adminName, String note) {
        liftedAt = at;
        liftedBy = adminSubject;
        liftedByName = adminName;
        liftNote = note;
    }
}
