package at.htl.moderation;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;

import java.time.LocalDateTime;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

/** Read access to suspensions; used wherever suspended users and their parties must be hidden or refused. */
@ApplicationScoped
public class SuspensionRepository {

    /**
     * JPQL condition: the host of party {@code p} is not suspended. Callers bind {@code :suspensionNow}.
     * Hidden parties answer like missing ones and never reveal the suspension.
     */
    public static final String HOST_NOT_SUSPENDED =
            "NOT EXISTS (SELECT s.id FROM UserSuspension s WHERE s.user = p.host_user AND " + UserSuspension.ACTIVE + ")";

    @Inject
    EntityManager em;

    public Optional<UserSuspension> active(Long userId, LocalDateTime now) {
        if (userId == null) {
            return Optional.empty();
        }
        return em.createQuery("SELECT s FROM UserSuspension s WHERE s.user.id = :userId AND " + UserSuspension.ACTIVE
                        + " ORDER BY s.startsAt DESC", UserSuspension.class)
                .setParameter("userId", userId)
                .setParameter("suspensionNow", now)
                .setMaxResults(1)
                .getResultStream()
                .findFirst();
    }

    public boolean isSuspended(Long userId) {
        return active(userId, LocalDateTime.now()).isPresent();
    }

    /** IDs of all currently suspended users; few at any time. */
    public Set<Long> suspendedUserIds() {
        return new HashSet<>(em.createQuery("SELECT DISTINCT s.user.id FROM UserSuspension s WHERE " + UserSuspension.ACTIVE,
                        Long.class)
                .setParameter("suspensionNow", LocalDateTime.now())
                .getResultList());
    }

    /** Every suspension of the user, newest first. */
    public List<UserSuspension> history(long userId) {
        return em.createQuery("SELECT s FROM UserSuspension s WHERE s.user.id = :userId ORDER BY s.startsAt DESC, s.id DESC",
                        UserSuspension.class)
                .setParameter("userId", userId)
                .getResultList();
    }
}
