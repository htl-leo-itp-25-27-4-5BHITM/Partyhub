package at.htl.auth;

import at.htl.user.*;
import at.htl.notificationsettings.UserNotificationSettingsRepository;
import at.htl.security.KeycloakAccountService;
import io.quarkus.security.identity.SecurityIdentity;
import jakarta.validation.Validation;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import java.util.Optional;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProfileProvisioningTest {
    CurrentUserResolver resolver;
    UserRepository users;
    JsonWebToken jwt;

    @BeforeEach void setup() {
        resolver = new CurrentUserResolver();
        users = mock(UserRepository.class);
        jwt = mock(JsonWebToken.class);
        resolver.userRepository = users;
        resolver.jwt = jwt;
        resolver.securityIdentity = mock(SecurityIdentity.class);
        resolver.notificationSettingsRepository = mock(UserNotificationSettingsRepository.class);
        resolver.welcomeEmailService = mock(WelcomeEmailService.class);
        resolver.keycloakAccounts = mock(KeycloakAccountService.class);
        resolver.suspensions = mock(at.htl.moderation.SuspensionRepository.class);
        resolver.validator = Validation.buildDefaultValidatorFactory().getValidator();
        when(jwt.getRawToken()).thenReturn("access-token");
        when(jwt.getClaim("sub")).thenReturn("google-subject");
        when(jwt.getClaim("email")).thenReturn("private@example.com");
        when(jwt.getClaim("preferred_username")).thenReturn("private@example.com");
        when(jwt.getClaim("name")).thenReturn("private@example.com");
    }

    @Test void googleClaimsStayPrivateUntilConfirmation() {
        when(resolver.keycloakAccounts.registeredWithGoogle("access-token")).thenReturn(true);
        when(jwt.getClaim("given_name")).thenReturn("Ada");
        when(jwt.getClaim("family_name")).thenReturn("Lovelace");
        User user = resolver.requireCurrentUser();
        assertEquals("PartyHub member", user.getDisplayName());
        assertTrue(user.isProfileConfirmationPending());
        assertTrue(user.getDistinctName().matches("[A-Za-z0-9._]{3,30}"));
        assertFalse(user.getDistinctName().contains("private"));
        assertEquals("Ada", resolver.profileNameSuggestions().get("firstName"));
        assertEquals("Lovelace", resolver.profileNameSuggestions().get("lastName"));
    }

    @Test void emailRegistrationKeepsEnteredProfileWithoutConfirmation() {
        when(jwt.getClaim("preferred_username")).thenReturn("ada.lovelace");
        when(jwt.getClaim("given_name")).thenReturn("Ada");
        when(jwt.getClaim("family_name")).thenReturn("Lovelace");
        User user = resolver.requireCurrentUser();
        assertEquals("Ada Lovelace", user.getDisplayName());
        assertEquals("ada.lovelace", user.getDistinctName());
        assertFalse(user.isProfileConfirmationPending());
    }

    @Test void providerLookupFailureDoesNotPublishOrProvision() {
        when(resolver.keycloakAccounts.registeredWithGoogle("access-token"))
                .thenThrow(new KeycloakAccountService.KeycloakUnavailableException("unavailable"));
        assertThrows(jakarta.ws.rs.ServiceUnavailableException.class, resolver::requireCurrentUser);
        verify(users, never()).persist(any(User.class));
    }

    @Test void missingClaimsAndHandleCollision() {
        when(users.findByDistinctName(anyString())).thenReturn(new User(), (User) null);
        User user = resolver.requireCurrentUser();
        assertEquals("", resolver.profileNameSuggestions().get("firstName"));
        assertEquals("", resolver.profileNameSuggestions().get("lastName"));
        assertTrue(user.getDistinctName().matches("[A-Za-z0-9._]{3,30}"));
        verify(users, times(2)).findByDistinctName(anyString());
    }

    @Test void repeatLoginPreservesConfirmedValues() {
        User user = new User();
        user.setDisplayName("Chosen name");
        user.setDistinctName("chosen.handle");
        when(users.findByKeycloakId("google-subject")).thenReturn(Optional.of(user));
        assertSame(user, resolver.requireCurrentUser());
        assertEquals("Chosen name", user.getDisplayName());
        assertEquals("chosen.handle", user.getDistinctName());
        assertFalse(user.isProfileConfirmationPending());
    }

    @Test void linkingPreservesChosenProfile() {
        User user = new User();
        user.setDisplayName("Existing choice");
        user.setDistinctName("existing.handle");
        when(users.findUnlinkedByUsernameOrEmail(any(), any())).thenReturn(Optional.of(user));
        when(users.linkKeycloakId(user, "google-subject")).thenReturn(user);
        assertSame(user, resolver.requireCurrentUser());
        assertEquals("Existing choice", user.getDisplayName());
        assertEquals("existing.handle", user.getDistinctName());
        assertFalse(user.isProfileConfirmationPending());
    }
}
