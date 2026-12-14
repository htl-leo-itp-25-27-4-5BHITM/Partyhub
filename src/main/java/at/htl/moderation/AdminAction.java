package at.htl.moderation;

import at.htl.report.ReportCategory;
import at.htl.report.ReportTargetType;
import jakarta.persistence.*;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;

import java.time.LocalDateTime;
import java.util.Map;

/** One entry of the admin audit log. Written with the action it records; never updated or deleted by the app. */
@Entity
@Table(name = "admin_action", indexes = {
        @Index(name = "admin_action_time_idx", columnList = "created_at, id"),
        @Index(name = "admin_action_target_idx", columnList = "target_type, target_id")
})
public class AdminAction {

    public enum Type {
        SUSPEND_USER, CHANGE_SUSPENSION, LIFT_SUSPENSION, CANCEL_PARTY, DELETE_MEDIA, START_REPORT_REVIEW,
        SET_REPORT_PRIORITY, RESOLVE_REPORTS
    }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "admin_sub", nullable = false, updatable = false)
    String adminSub;

    @Column(name = "admin_username", nullable = false, updatable = false)
    String adminUsername;

    @Enumerated(EnumType.STRING)
    @Column(name = "action", nullable = false, length = 32, updatable = false)
    Type action;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_type", nullable = false, length = 16, updatable = false)
    ReportTargetType targetType;

    @Column(name = "target_id", nullable = false, updatable = false)
    Long targetId;

    /** JSON: the target's display data at the time of the action, e.g. a deleted party's title. */
    @Column(name = "snapshot", columnDefinition = "text", updatable = false)
    String snapshot;

    @Enumerated(EnumType.STRING)
    @Column(name = "category", length = 40, updatable = false)
    ReportCategory category;

    @Column(name = "user_message", length = 500, updatable = false)
    String userMessage;

    @Column(name = "internal_note", length = 1000, updatable = false)
    String internalNote;

    /** JSON: what else the action changed, e.g. canceled party IDs or the Keycloak result. */
    @Column(name = "affected", columnDefinition = "text", updatable = false)
    String affected;

    @Column(name = "created_at", nullable = false, updatable = false)
    LocalDateTime createdAt;

    protected AdminAction() {
    }

    AdminAction(String adminSub, String adminUsername, Type action, ReportTargetType targetType, long targetId,
                Map<String, Object> snapshot, ReportCategory category, String userMessage, String internalNote,
                Map<String, Object> affected, LocalDateTime createdAt) {
        this.adminSub = adminSub;
        this.adminUsername = adminUsername;
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.snapshot = toJson(snapshot);
        this.category = category;
        this.userMessage = userMessage;
        this.internalNote = internalNote;
        this.affected = toJson(affected);
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public String getAdminSub() { return adminSub; }
    public String getAdminUsername() { return adminUsername; }
    public Type getAction() { return action; }
    public ReportTargetType getTargetType() { return targetType; }
    public Long getTargetId() { return targetId; }
    public Map<String, Object> getSnapshot() { return fromJson(snapshot); }
    public ReportCategory getCategory() { return category; }
    public String getUserMessage() { return userMessage; }
    public String getInternalNote() { return internalNote; }
    public Map<String, Object> getAffected() { return fromJson(affected); }
    public LocalDateTime getCreatedAt() { return createdAt; }

    // Plain mapper: the audit columns hold simple maps of strings, numbers, booleans and lists.
    private static final ObjectMapper JSON = new ObjectMapper();

    private static String toJson(Map<String, Object> value) {
        if (value == null) return null;
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Audit data is not serialisable", e);
        }
    }

    private static Map<String, Object> fromJson(String value) {
        if (value == null) return null;
        try {
            return JSON.readValue(value, new TypeReference<>() {});
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Stored audit data is not valid JSON", e);
        }
    }
}
