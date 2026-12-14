package at.htl.report;

import java.util.Arrays;
import java.util.EnumSet;
import java.util.List;
import java.util.Set;

import static at.htl.report.ReportPriority.HIGH;
import static at.htl.report.ReportPriority.LOW;
import static at.htl.report.ReportPriority.NORMAL;
import static at.htl.report.ReportTargetType.MEDIA;
import static at.htl.report.ReportTargetType.PARTY;
import static at.htl.report.ReportTargetType.USER;

/**
 * Report reasons with their priority and the targets each one fits, as in the content-reports spec. Stored in
 * {@code content_report.category}; the database check constraint lists the same values.
 */
public enum ReportCategory {
    SPAM("Spam or advertising", LOW, USER, PARTY, MEDIA),
    HARASSMENT("Harassment or bullying", HIGH, USER, PARTY, MEDIA),
    HATE_SPEECH("Hate speech or discrimination", HIGH, USER, PARTY, MEDIA),
    NUDITY("Nudity or sexual content", HIGH, USER, PARTY, MEDIA),
    VIOLENCE("Violence or dangerous content", HIGH, USER, PARTY, MEDIA),
    DRUGS("Drugs or illegal activity", HIGH, PARTY, MEDIA),
    FAKE_PROFILE("Fake profile or impersonation", NORMAL, USER),
    SCAM_PARTY("Fake or scam party", NORMAL, PARTY),
    AGE_INAPPROPRIATE("Not suitable for the age group", HIGH, PARTY),
    WRONG_INFORMATION("Wrong information", LOW, PARTY),
    PRIVACY_VIOLATION("Privacy violation", NORMAL, MEDIA),
    /** Requires a free-text explanation. */
    OTHER("Other", NORMAL, USER, PARTY, MEDIA);

    private final String label;
    private final ReportPriority priority;
    private final Set<ReportTargetType> targets;

    ReportCategory(String label, ReportPriority priority, ReportTargetType first, ReportTargetType... more) {
        this.label = label;
        this.priority = priority;
        this.targets = EnumSet.of(first, more);
    }

    public String label() {
        return label;
    }

    /** For admins only: how urgent a report with this reason is. */
    ReportPriority priority() {
        return priority;
    }

    public boolean fits(ReportTargetType target) {
        return target != null && targets.contains(target);
    }

    public boolean requiresText() {
        return this == OTHER;
    }

    /** The categories offered for a target, in display order. */
    public static List<ReportCategory> forTarget(ReportTargetType target) {
        return Arrays.stream(values()).filter(category -> category.fits(target)).toList();
    }
}
