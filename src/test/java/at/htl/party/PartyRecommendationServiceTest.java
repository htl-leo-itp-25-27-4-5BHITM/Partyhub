package at.htl.party;

import at.htl.location.Location;
import at.htl.party.PartyRecommendationService.Preferences;
import at.htl.user.User;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PartyRecommendationServiceTest {
    private Party party(long id, long hostId, int friends) {
        User host = new User();
        host.setId(hostId);
        Party party = new Party();
        party.setId(id);
        party.setTime_start(LocalDateTime.of(2030, 1, 1, 20, 0));
        party.setHost_user(host);
        party.setDiscoverySocial(new PartySocialService.Summary(null, friends, List.of()));
        return party;
    }

    @Test
    void weightedSignalsAndReasonsAgreeForSingleSignalCandidates() {
        Party social = party(6, 6, 3);
        Party themed = party(5, 5, 0);
        themed.setTheme("  TeChNo  ");
        Party nearby = party(4, 4, 0);
        Location location = new Location();
        location.setLatitude(48.1);
        location.setLongitude(14);
        nearby.setLocation(location);
        Party popular = party(3, 3, 0);
        Party familiar = party(2, 2, 0);
        Party discovery = party(1, 1, 0);
        Preferences preferences = new Preferences(Set.of(2L));
        preferences.add(100L, "techno", 100L);
        var ranked = PartyRecommendationService.order(
                List.of(discovery, familiar, popular, nearby, themed, social),
                preferences, Map.of(3L, 1000L), 48.0, 14.0);
        assertEquals(List.of(social, themed, nearby, popular, familiar, discovery), ranked);
        assertEquals(List.of("friends", "theme", "nearby", "popular", "host", "discover"),
                ranked.stream().map(Party::getRecommendationReason).toList());
    }

    @Test
    void coldStartUsesTimeThenIdAndMakesNoClaimsAboutLocationOrHistory() {
        Party later = party(1, 1, 0);
        later.setTime_start(later.getTime_start().plusHours(1));
        Party second = party(3, 3, 0);
        second.setLocation(new Location());
        Party first = party(2, 2, 0);
        var ranked = PartyRecommendationService.order(List.of(later, second, first),
                new Preferences(Set.of()), Map.of(), null, null);
        assertEquals(List.of(first, second, later), ranked);
        for (Party party : ranked) assertEquals("discover", party.getRecommendationReason());
    }

    @Test
    void repeatPenaltyPreservesStrongMatchesAndDemotesCloseOnes() {
        Party first = party(4, 1, 3);
        Party second = party(3, 1, 2);
        Party third = party(2, 1, 1);
        Party different = party(1, 2, 1);
        // The third party leads the other host by four points before the six-point deduction.
        var ranked = PartyRecommendationService.order(List.of(second, first, third, different),
                new Preferences(Set.of()), Map.of(third.getId(), 8L), null, null);
        assertEquals(List.of(first, second, different, third), ranked);
    }

    @Test
    void strongestEligibleSignalExplainsMixedMatches() {
        Preferences preferences = new Preferences(Set.of());
        preferences.add(100L, "Techno", 100L);
        Party themed = party(1, 1, 2);
        themed.setTheme("Techno");
        Party social = party(2, 2, 3);
        social.setTheme("Techno");
        Party nearby = party(3, 3, 1);
        nearby.setLocation(new Location());
        PartyRecommendationService.order(List.of(themed, social, nearby), preferences, Map.of(), 0.0, 0.0);
        assertEquals("theme", themed.getRecommendationReason());
        assertEquals("friends", social.getRecommendationReason());
        assertEquals("nearby", nearby.getRecommendationReason());
    }

    @Test
    void savedPartyCanStillMatchIndependentHistoryOrAnExplicitFollow() {
        Preferences preferences = new Preferences(Set.of(1L));
        Party saved = party(1, 1, 0);
        saved.setTheme("Techno");
        preferences.add(1L, "Techno", 1L);
        PartyRecommendationService.order(List.of(saved), preferences, Map.of(), null, null);
        assertEquals("host", saved.getRecommendationReason());
        preferences.add(2L, "techno", 2L);
        PartyRecommendationService.order(List.of(saved), preferences, Map.of(), null, null);
        assertEquals("theme", saved.getRecommendationReason());
    }
}
