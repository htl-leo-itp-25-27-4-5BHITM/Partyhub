package at.htl.auth;

import java.util.Optional;

import at.htl.notificationsettings.UserNotificationSettings;
import at.htl.notificationsettings.UserNotificationSettingsRepository;
import at.htl.security.KeycloakAccountService;
import at.htl.user.User;
import at.htl.user.UserRepository;
import io.quarkus.runtime.LaunchMode;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.ForbiddenException;
import jakarta.ws.rs.NotAuthorizedException;
import jakarta.ws.rs.ServiceUnavailableException;
import org.eclipse.microprofile.jwt.JsonWebToken;

@ApplicationScoped
public class CurrentUserResolver {

    @Inject
    UserRepository userRepository;

    @Inject
    UserNotificationSettingsRepository notificationSettingsRepository;

    @Inject
    JsonWebToken jwt;

    @Inject
    SecurityIdentity securityIdentity;

    @Inject
    WelcomeEmailService welcomeEmailService;

    @Inject
    KeycloakAccountService keycloakAccounts;

    @Inject
    jakarta.validation.Validator validator;

    @Inject
    at.htl.moderation.SuspensionRepository suspensions;

    /** Keycloak realm role of platform admins. Admin accounts are never PartyHub users. */
    public static final String ADMIN_ROLE = "admin";

    /** The acting party user. Suspended accounts are refused with their suspension details. */
    @Transactional
    public User requireCurrentUser() {
        User user = requireCurrentUserEvenIfSuspended();
        refuseIfSuspended(user);
        return user;
    }

    /**
     * The acting party user without the suspension check. Only for the endpoints a suspended user may still use,
     * such as reading their own suspension.
     */
    @Transactional
    public User requireCurrentUserEvenIfSuspended() {
        String subject = currentSubject()
                .filter(value -> !value.isBlank())
                .orElseThrow(() -> new NotAuthorizedException("Bearer token required"));
        if (isAdmin()) {
            // Admins manage the platform from the admin area; never link or provision them as party users.
            throw new ForbiddenException("Admin accounts cannot use party user endpoints");
        }

        return resolveSubject(subject);
    }

    private User resolveSubject(String subject) {
        if (Boolean.TRUE.equals(securityIdentity.getAttribute("partyhub.test-bypass"))) {
            final long fixtureId;
            try {
                fixtureId = Long.parseLong(subject);
            } catch (NumberFormatException invalidSubject) {
                throw new NotAuthorizedException("Bearer");
            }
            return userRepository.findById(fixtureId)
                    .orElseThrow(() -> new NotAuthorizedException("Bearer"));
        }
        return userRepository.findByKeycloakId(subject)
                .map(this::syncEmailFromToken)
                .orElseGet(() -> {
                    try {
                        return linkOrCreateUser(subject);
                    } catch (org.hibernate.exception.ConstraintViolationException conflict) {
                        // Another transaction may have provisioned this subject or handle first.
                        throw new jakarta.ws.rs.ClientErrorException(jakarta.ws.rs.core.Response.Status.CONFLICT);
                    }
                });
    }

    /**
     * Keycloak owns the login e-mail; the profile follows it (e.g. after an admin changed it).
     * Tokens issued before the last confirmed e-mail change still carry the old address.
     */
    private User syncEmailFromToken(User user) {
        claimAsString("email")
                .filter(tokenEmail -> shouldTakeTokenEmail(user, tokenEmail, safeIssuedAt()))
                .ifPresent(email -> {
                    notificationSettingsRepository.findForUpdate(user.getId())
                            .ifPresent(settings -> settings.setRecommendationToken(null));
                    user.setEmail(email);
                });
        return user;
    }

    static boolean shouldTakeTokenEmail(User user, String tokenEmail, long issuedAtSeconds) {
        if (tokenEmail == null || tokenEmail.isBlank() || tokenEmail.equalsIgnoreCase(String.valueOf(user.getEmail()))) {
            return false;
        }
        return issuedAtSeconds > 0 && (user.getEmailChangedAt() == null
                || issuedAtSeconds > user.getEmailChangedAt().toEpochSecond());
    }

    private long safeIssuedAt() {
        try {
            return jwt.getIssuedAtTime();
        } catch (RuntimeException e) {
            return 0;
        }
    }

    @Transactional
    public Optional<User> currentUserIfAuthenticated() {
        if (securityIdentity == null || securityIdentity.isAnonymous() || isAdmin()) {
            // Optional-auth endpoints treat an admin like an anonymous visitor instead of provisioning a user.
            return Optional.empty();
        }

        return currentSubject()
                .filter(value -> !value.isBlank())
                .map(this::resolveSubject)
                .map(user -> {
                    refuseIfSuspended(user);
                    return user;
                });
    }

    private void refuseIfSuspended(User user) {
        suspensions.active(user.getId(), java.time.LocalDateTime.now()).ifPresent(suspension -> {
            throw new at.htl.moderation.AccountSuspendedException(suspension);
        });
    }

    /** Legacy profile routes include an id, but only the authenticated owner may use them. */
    @Transactional
    public User requireProfileOwner(Long profileId) {
        User actor = requireCurrentUser();
        if (!actor.getId().equals(profileId)) {
            throw new ForbiddenException();
        }
        return actor;
    }

    public Long requireCurrentUserId() {
        return requireCurrentUser().getId();
    }

    public Optional<Long> currentUserIdIfAuthenticated() {
        return currentUserIfAuthenticated().map(User::getId);
    }

    /** True when the validated token carries the {@value #ADMIN_ROLE} realm role. */
    public boolean isAdmin() {
        return securityIdentity != null && !securityIdentity.isAnonymous() && securityIdentity.hasRole(ADMIN_ROLE);
    }

    private boolean provesOwnership(User candidate, String email) {
        // Only synthetic @TestSecurity principals may stand in for fixtures without tokens.
        if (LaunchMode.current() == LaunchMode.TEST && currentTokenSubject().isEmpty()
                && securityIdentity.getPrincipal() != null
                && !(securityIdentity.getPrincipal() instanceof JsonWebToken)) {
            return true;
        }
        return email != null && email.equalsIgnoreCase(candidate.getEmail())
                && Boolean.TRUE.equals(jwt.getClaim("email_verified"));
    }

    private User linkOrCreateUser(String subject) {
        if (userRepository.wasDeleted(subject)) {
            throw new NotAuthorizedException("Bearer");
        }
        String username = claimAsString("preferred_username")
                .or(() -> claimAsString("username"))
                .or(this::principalName)
                .filter(at.htl.validation.InputPolicy::handle)
                .orElse(null);
        String email = claimAsString("email")
                .map(at.htl.validation.InputPolicy::optional)
                .filter(value -> validator.validate(new at.htl.user.UserCreateDto(null, null, value, null, null)).isEmpty())
                .orElse(null);

        Optional<User> existingUser = userRepository.findUnlinkedByUsernameOrEmail(username, email);
        if (existingUser.isPresent() && provesOwnership(existingUser.get(), email)) {
            try {
                return userRepository.linkKeycloakId(existingUser.get(), subject);
            } catch (at.htl.user.AccountLinkConflictException conflict) {
                throw new jakarta.ws.rs.ClientErrorException(jakarta.ws.rs.core.Response.Status.CONFLICT);
            }
        }

        boolean googleRegistration;
        try {
            googleRegistration = registeredWithGoogle();
        } catch (KeycloakAccountService.KeycloakUnavailableException unavailable) {
            // Retry provisioning after Keycloak recovers instead of guessing and publishing imported names.
            throw new ServiceUnavailableException("Account setup is temporarily unavailable");
        }

        String handle = googleRegistration ? null : username;
        if (handle == null || !handle.matches("[A-Za-z0-9._]{3,30}") || userRepository.handleTaken(handle)) {
            do {
                handle = "member_" + java.util.UUID.randomUUID().toString().replace("-", "").substring(0, 23);
            } while (userRepository.handleTaken(handle));
        }

        User user = new User();
        user.setKeycloakId(subject);
        user.setUsername(handle);
        user.setDistinctName(handle);
        user.setEmail(email);
        String registeredName = (safeNameClaim("given_name") + " " + safeNameClaim("family_name")).strip();
        user.setDisplayName(googleRegistration || registeredName.isEmpty() ? "PartyHub member" : registeredName);
        user.setProfileConfirmationPending(googleRegistration);
        user.markOnboardingPending();
        userRepository.persist(user);

        UserNotificationSettings settings = new UserNotificationSettings(user);
        notificationSettingsRepository.persist(settings);

        welcomeEmailService.scheduleWelcome(user);

        return user;
    }

    /** Suggestions are private and never published until the owner confirms them. */
    public java.util.Map<String, String> profileNameSuggestions() {
        return java.util.Map.of("firstName", safeNameClaim("given_name"),
                "lastName", safeNameClaim("family_name"));
    }

    private String safeNameClaim(String claim) {
        return claimAsString(claim).filter(value -> at.htl.validation.InputPolicy.singleLine(value, 80))
                .filter(value -> !value.contains("@")).orElse("");
    }

    public boolean registeredWithGoogle() {
        return keycloakAccounts.registeredWithGoogle(safeString(jwt::getRawToken).orElse(null), authenticatedSubject());
    }

    /** Compare a linked identity with the actual principal before destructive provider operations. */
    public String authenticatedSubject() {
        return currentSubject().orElseThrow(() -> new NotAuthorizedException("Bearer"));
    }

    private Optional<String> currentSubject() {
        return currentTokenSubject().or(() -> LaunchMode.current() == LaunchMode.NORMAL
                ? Optional.empty() : principalName());
    }

    private Optional<String> currentTokenSubject() {
        return claimAsString("sub").or(() -> safeString(jwt::getSubject));
    }

    private Optional<String> principalName() {
        if (securityIdentity == null ||
                securityIdentity.isAnonymous() ||
                securityIdentity.getPrincipal() == null) {
            return Optional.empty();
        }
        return Optional.ofNullable(securityIdentity.getPrincipal().getName());
    }

    private Optional<String> claimAsString(String claimName) {
        return safeString(() -> {
            Object value = jwt.getClaim(claimName);
            return value instanceof String text ? text : null;
        });
    }

    private Optional<String> safeString(StringSupplier supplier) {
        try {
            String value = supplier.get();
            if (value == null || value.isBlank()) {
                return Optional.empty();
            }
            return Optional.of(value);
        } catch (RuntimeException ignored) {
            return Optional.empty();
        }
    }

    @FunctionalInterface
    private interface StringSupplier {
        String get();
    }
}
