package at.htl.report;

import org.junit.jupiter.api.Test;

import java.util.EnumSet;
import java.util.Map;
import java.util.Set;

import static at.htl.report.ReportTargetType.MEDIA;
import static at.htl.report.ReportTargetType.PARTY;
import static at.htl.report.ReportTargetType.USER;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Keeps the categories in line with the table in openspec/changes/content-reports/specs/content-reports/spec.md. */
class ReportCategoryTest {

    static final Map<ReportCategory, Set<ReportTargetType>> SPEC_TABLE = Map.ofEntries(
            Map.entry(ReportCategory.SPAM, EnumSet.of(USER, PARTY, MEDIA)),
            Map.entry(ReportCategory.HARASSMENT, EnumSet.of(USER, PARTY, MEDIA)),
            Map.entry(ReportCategory.HATE_SPEECH, EnumSet.of(USER, PARTY, MEDIA)),
            Map.entry(ReportCategory.NUDITY, EnumSet.of(USER, PARTY, MEDIA)),
            Map.entry(ReportCategory.VIOLENCE, EnumSet.of(USER, PARTY, MEDIA)),
            Map.entry(ReportCategory.DRUGS, EnumSet.of(PARTY, MEDIA)),
            Map.entry(ReportCategory.FAKE_PROFILE, EnumSet.of(USER)),
            Map.entry(ReportCategory.SCAM_PARTY, EnumSet.of(PARTY)),
            Map.entry(ReportCategory.AGE_INAPPROPRIATE, EnumSet.of(PARTY)),
            Map.entry(ReportCategory.WRONG_INFORMATION, EnumSet.of(PARTY)),
            Map.entry(ReportCategory.PRIVACY_VIOLATION, EnumSet.of(MEDIA)),
            Map.entry(ReportCategory.OTHER, EnumSet.of(USER, PARTY, MEDIA)));

    @Test
    void everyCategoryFitsExactlyTheTargetsOfTheSpecTable() {
        assertEquals(SPEC_TABLE.keySet(), EnumSet.allOf(ReportCategory.class));
        for (ReportCategory category : ReportCategory.values()) {
            for (ReportTargetType target : ReportTargetType.values()) {
                assertEquals(SPEC_TABLE.get(category).contains(target), category.fits(target), category + " / " + target);
            }
        }
    }

    @Test
    void onlyOtherRequiresText() {
        for (ReportCategory category : ReportCategory.values()) {
            assertEquals(category == ReportCategory.OTHER, category.requiresText());
        }
    }

    @Test
    void targetListsKeepDisplayOrderAndEndWithOther() {
        assertEquals(10, ReportCategory.forTarget(PARTY).size());
        assertEquals(7, ReportCategory.forTarget(USER).size());
        assertEquals(8, ReportCategory.forTarget(MEDIA).size());
        for (ReportTargetType target : ReportTargetType.values()) {
            var list = ReportCategory.forTarget(target);
            assertEquals(ReportCategory.OTHER, list.get(list.size() - 1));
        }
        assertTrue(ReportCategory.forTarget(MEDIA).contains(ReportCategory.PRIVACY_VIOLATION));
        assertFalse(ReportCategory.forTarget(USER).contains(ReportCategory.DRUGS));
    }

    @Test
    void feedbackNamesTheTargetButNeverTheNote() {
        var report = new ContentReport(null, PARTY, 1, ReportCategory.SPAM, null, "Rooftop", "host", null);
        report.resolve(ReportStatus.ACTION_TAKEN, "internal: host warned twice", "sub", "admin", null);
        String message = ReportReviewService.feedback(report, ReportStatus.ACTION_TAKEN);
        assertEquals("Thanks for reporting the party \"Rooftop\". We reviewed it and took action.", message);
        assertFalse(message.contains("internal"));

        var user = new ContentReport(null, USER, 2, ReportCategory.SPAM, null, "x".repeat(300), null, null);
        String dismissed = ReportReviewService.feedback(user, ReportStatus.DISMISSED);
        assertTrue(dismissed.endsWith("found no violation of our rules."));
        assertTrue(dismissed.length() <= 255, "fits the notification message column");
    }

    @Test
    void prioritiesFollowTheSpecTable() {
        Map<ReportPriority, Set<ReportCategory>> table = Map.of(
                ReportPriority.HIGH, EnumSet.of(ReportCategory.VIOLENCE, ReportCategory.HATE_SPEECH, ReportCategory.HARASSMENT,
                        ReportCategory.NUDITY, ReportCategory.DRUGS, ReportCategory.AGE_INAPPROPRIATE),
                ReportPriority.NORMAL, EnumSet.of(ReportCategory.FAKE_PROFILE, ReportCategory.SCAM_PARTY,
                        ReportCategory.PRIVACY_VIOLATION, ReportCategory.OTHER),
                ReportPriority.LOW, EnumSet.of(ReportCategory.SPAM, ReportCategory.WRONG_INFORMATION));
        for (ReportCategory category : ReportCategory.values()) {
            assertTrue(table.get(category.priority()).contains(category), category + " is " + category.priority());
        }
    }
}
