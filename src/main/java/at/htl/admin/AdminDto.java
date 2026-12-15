package at.htl.admin;

import at.htl.dashboard.DashboardRange;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

/**
 * Responses of the admin API. Dedicated records so that no profile field (phone number, birth date, location)
 * can reach an admin by accident. User-supplied text is HTML-encoded, as in the host dashboard.
 */
public final class AdminDto {

    private AdminDto() {
    }

    /**
     * {@code joins} counts the guests of all parties; {@code activeGuests} (different people) and {@code activeJoins}
     * (sign-ups) only those of parties that are not over. {@code waitingTickets}: support tickets waiting for the team.
     */
    public record Totals(long users, long parties, long publicParties, long privateParties, long joins,
                         long activeGuests, long activeJoins, long waitingTickets) {}

    /** Everything the overview tab shows, taken at the same moment ({@code overview.to}). */
    public record Dashboard(Overview overview, List<HostRank> topHosts, List<PartyRank> topParties,
                            List<FollowedRank> mostFollowed) {}

    public record SeriesPoint(LocalDate start, long partiesCreated, long joins) {}

    public record Overview(String range, LocalDateTime from, LocalDateTime to, Totals totals,
                           long partiesCreated, long joins, DashboardRange.Bucket bucket, List<SeriesPoint> series) {}

    public record UserRef(long id, String handle, String displayName) {}

    public record HostRank(UserRef user, long parties) {}

    public record PartyRank(long id, String title, String visibility, String hostHandle, LocalDateTime timeStart,
                            long guests, long favorites) {}

    public record FollowedRank(UserRef user, long followers) {}

    public record Ranking<T>(String range, int limit, List<T> entries) {}

    public record Page<T>(int page, int size, long total, List<T> items) {}

    public record UserSummary(long id, String handle, String displayName, boolean privateAccount) {}

    public record PartySummary(long id, String title, String visibility, String hostHandle, LocalDateTime timeStart) {}

    public record UserDetail(long id, String handle, String displayName, String email, boolean privateAccount,
                             long partiesHosted, long partiesJoined, long followers, long following,
                             List<PartySummary> hostedParties) {}

    public record PartyDetail(long id, String title, String visibility, UserRef host, LocalDateTime timeStart,
                              LocalDateTime timeEnd, LocalDateTime createdAt, Integer capacity,
                              long guests, long favorites) {}
}
