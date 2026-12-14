package at.htl.report;

import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;

class ReportFeedbackKeyTest {

    private static ContentReport report(ReportTargetType type, String label) {
        return new ContentReport(null, type, 1L, ReportCategory.SPAM, null, label, null, LocalDateTime.now());
    }

    @Test
    void keyNamesTargetAndOutcome() {
        assertEquals("notifications.system.reportReviewed.party.actionTaken",
                ReportReviewService.feedbackKey(report(ReportTargetType.PARTY, "x"), ReportStatus.ACTION_TAKEN));
        assertEquals("notifications.system.reportReviewed.user.noViolation",
                ReportReviewService.feedbackKey(report(ReportTargetType.USER, "x"), ReportStatus.DISMISSED));
        assertEquals("notifications.system.reportReviewed.media.noViolation",
                ReportReviewService.feedbackKey(report(ReportTargetType.MEDIA, "x"), ReportStatus.DISMISSED));
    }

    @Test
    void englishFeedbackIsUnchanged() {
        assertEquals("Thanks for reporting the party \"Fest\". We reviewed it and took action.",
                ReportReviewService.feedback(report(ReportTargetType.PARTY, "Fest"), ReportStatus.ACTION_TAKEN));
    }
}
