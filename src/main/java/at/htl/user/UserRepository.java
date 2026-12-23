package at.htl.user;

import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.Optional;

import org.jboss.logging.Logger;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import at.htl.profile_picture.ProfilePicture;

@ApplicationScoped
public class UserRepository {
    @Inject
    EntityManager em;
    @Inject
    Logger logger;

    public UserRepository() {

    }

    public boolean wasDeleted(String subject) {
        return em.find(AccountDeletion.class, AccountDeletion.digest(subject)) != null;
    }

    public List<User> getUsers() {
        return em.createQuery("SELECT u FROM User u ORDER BY u.id", User.class).setMaxResults(100).getResultList();
    }

    public List<User> getUsersByDistinctNameSearch(String search) {
        String like = "%" + search.trim().toLowerCase() + "%";
        String jpql =
        """
        SELECT u FROM User u WHERE LOWER(u.distinctName) like :substring
        """;
        return em.createQuery(jpql, User.class).setParameter("substring", like).setMaxResults(100).getResultList();
    }

    public User getUser(long id) {
        return em.find(User.class, id);
    }

    public Optional<User> findById(Long id) {
        return Optional.ofNullable(em.find(User.class, id));
    }

    public User findByEmail(String email) {
        List<User> res = em.createQuery("SELECT u FROM User u WHERE u.email = :email", User.class)
                .setParameter("email", email)
                .setMaxResults(1)
                .getResultList();
        return res.isEmpty() ? null : res.get(0);
    }

    public User findByDistinctName(String distinctName) {
        User res = em.createQuery("SELECT u FROM User u WHERE LOWER(u.distinctName) = :distinctName", User.class)
                .setParameter("distinctName", distinctName.trim().toLowerCase())
                .getSingleResultOrNull();
        return res;
    }

    public Optional<User> findByUsername(String username) {
        List<User> res = em.createQuery("SELECT u FROM User u WHERE u.username = :username", User.class)
                .setParameter("username", username)
                .setMaxResults(1)
                .getResultList();
        return res.isEmpty() ? Optional.empty() : Optional.of(res.get(0));
    }

    public Optional<User> findByKeycloakId(String keycloakId) {
        if (keycloakId == null || keycloakId.isBlank()) {
            return Optional.empty();
        }
        List<User> res = em.createQuery("SELECT u FROM User u WHERE u.keycloakId = :keycloakId", User.class)
                .setParameter("keycloakId", keycloakId)
                .setMaxResults(1)
                .getResultList();
        return res.isEmpty() ? Optional.empty() : Optional.of(res.get(0));
    }

    /** Legacy records can share a display handle. Only existence matters for provisioning. */
    public boolean handleTaken(String handle) {
        return !em.createQuery("""
                        SELECT u.id FROM User u
                        WHERE LOWER(u.username) = :handle OR LOWER(u.distinctName) = :handle
                        """, Long.class)
                .setParameter("handle", handle.toLowerCase(Locale.ROOT))
                .setMaxResults(1)
                .getResultList().isEmpty();
    }

    public Optional<User> findUnlinkedByUsernameOrEmail(String username, String email) {
        if ((username == null || username.isBlank()) && (email == null || email.isBlank())) {
            return Optional.empty();
        }

        String normalizedUsername = username != null ? username.trim().toLowerCase(Locale.ROOT) : null;
        String normalizedEmail = email != null ? email.trim().toLowerCase(Locale.ROOT) : null;

        List<User> res = em.createQuery(
                        "SELECT u FROM User u " +
                                "WHERE u.keycloakId IS NULL " +
                                "AND ((:username IS NOT NULL AND LOWER(u.username) = :username) " +
                                "OR (:username IS NOT NULL AND LOWER(u.distinctName) = :username) " +
                                "OR (:email IS NOT NULL AND LOWER(u.email) = :email))",
                        User.class)
                .setParameter("username", normalizedUsername)
                .setParameter("email", normalizedEmail)
                .setMaxResults(2)
                .getResultList();
        return res.size() == 1 ? Optional.of(res.get(0)) : Optional.empty();
    }

    public User linkKeycloakId(User user, String keycloakId) {
        // The resolver checked this address before taking the lock. Re-read after waiting
        // so an earlier login or profile change can never be overwritten by a stale entity.
        String checkedEmail = user.getEmail();
        em.refresh(user, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
        if (keycloakId.equals(user.getKeycloakId())) {
            return user;
        }
        if (user.getKeycloakId() != null || !Objects.equals(checkedEmail, user.getEmail())) {
            throw new AccountLinkConflictException();
        }
        user.setKeycloakId(keycloakId);
        em.flush();
        return user;
    }

    public void persist(User user) {
        em.persist(user);
    }

    public User createUser(User user) {
        em.persist(user);
        return user;
    }

    /** Empty when no user has this id. */
    public Optional<User> updateUser(Long id, UserCreateDto createUserDto) {
        logger.info("UserRepository.updateUser called with id: " + id);
        User user = getUser(id);
        if (user == null) {
            logger.warn("User not found: " + id);
            return Optional.empty();
        }
        user.setDisplayName(createUserDto.displayName());
        user.setDistinctName(createUserDto.distinctName());
        // E-mail is managed by the confirmed change flow.
        user.setPhoneNumber(createUserDto.phoneNumber());
        user.setBiography(createUserDto.biography());
        return Optional.of(em.merge(user));
    }

    public User save(User user) {
        return em.merge(user);
    }

    /** Marks onboarding as started; true only for the first caller. */
    public boolean claimOnboarding(Long userId) {
        return em.createQuery("UPDATE User u SET u.onboardingPending = false "
                        + "WHERE u.id = :id AND u.onboardingPending = true")
                .setParameter("id", userId)
                .executeUpdate() == 1;
    }

    /** Reloads the user under a row lock, so concurrent profile-picture writers wait for each other. */
    public void lockForUpdate(User user) {
        em.refresh(user, jakarta.persistence.LockModeType.PESSIMISTIC_WRITE);
    }

    public void persistProfilePicture(ProfilePicture picture) {
        em.persist(picture);
    }

    public void removeProfilePicture(ProfilePicture picture) {
        em.remove(em.contains(picture) ? picture : em.merge(picture));
    }
}
