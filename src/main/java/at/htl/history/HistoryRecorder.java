package at.htl.history;

import at.htl.calendar.GoogleCalendarService;
import at.htl.live.PartyChanged;
import at.htl.live.UserChanged;
import at.htl.party.Party;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;

import java.time.LocalDateTime;

/**
 * Writes follow and attendance history. Callers invoke it inside the transaction that
 * commits the state change, so a rollback also discards the history entry.
 */
@ApplicationScoped
public class HistoryRecorder {
    @Inject
    GoogleCalendarService calendar;

    @Inject
    EntityManager entityManager;

    @Inject
    Event<UserChanged> userChanged;

    @Inject
    Event<PartyChanged> partyChanged;

    @Transactional(Transactional.TxType.MANDATORY)
    public void recordFollow(long followerId, long followedId, FollowEventType type) {
        User follower = entityManager.getReference(User.class, followerId);
        User followed = entityManager.getReference(User.class, followedId);
        entityManager.persist(new FollowEvent(follower, followed, type, LocalDateTime.now()));
    }

    @Transactional(Transactional.TxType.MANDATORY)
    public void recordAttendance(Party party, User user, AttendanceEventType type) {
        entityManager.persist(new AttendanceEvent(party, user, type, LocalDateTime.now()));
        if (type == AttendanceEventType.JOINED) {
            calendar.enqueueJoin(user.getId(), party.getId());
        }
        // The host's dashboard counts joins; tell their open pages after commit.
        if (party.getHost_user() != null) {
            userChanged.fire(new UserChanged(party.getHost_user().getId(), UserChanged.ATTENDANCE));
        }
        // Open detail pages of this party update their guest list.
        partyChanged.fire(new PartyChanged(party.getId()));
    }
}
