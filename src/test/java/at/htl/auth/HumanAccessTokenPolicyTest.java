package at.htl.auth;

import io.quarkus.security.AuthenticationFailedException;
import io.quarkus.security.identity.SecurityIdentity;
import org.eclipse.microprofile.jwt.JsonWebToken;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class HumanAccessTokenPolicyTest {
    private final HumanAccessTokenPolicy policy = new HumanAccessTokenPolicy();
    private final SecurityIdentity identity = mock(SecurityIdentity.class);
    private final JsonWebToken token = mock(JsonWebToken.class);

    @BeforeEach
    void humanToken() {
        when(identity.getPrincipal()).thenReturn(token);
        when(token.getClaim("sub")).thenReturn("subject");
        when(token.getAudience()).thenReturn(Set.of("partyhub-api", "account"));
        when(token.getClaim("azp")).thenReturn("frontend");
        when(token.getClaim("typ")).thenReturn("Bearer");
    }

    @Test void bothHumanClientsAreAccepted() {
        assertSame(identity, policy.augment(identity, null).await().indefinitely());
        when(token.getClaim("azp")).thenReturn("partyhub-ios");
        assertSame(identity, policy.augment(identity, null).await().indefinitely());
    }

    private void rejected() {
        assertThrows(AuthenticationFailedException.class, () -> policy.augment(identity, null).await().indefinitely());
    }

    @Test void missingOrUnrelatedAudienceIsRefused() {
        when(token.getAudience()).thenReturn(null);
        rejected();
        when(token.getAudience()).thenReturn(Set.of("account"));
        rejected();
    }

    @Test void serviceIdentitiesAndUnapprovedClientsAreRefusedBeforeAdminChecks() {
        when(identity.hasRole("admin")).thenReturn(true);
        when(token.getClaim("azp")).thenReturn("partyhub-backend-admin");
        rejected();
        when(token.getClaim("azp")).thenReturn("frontend");
        when(token.containsClaim("client_id")).thenReturn(true);
        rejected();
        when(token.containsClaim("client_id")).thenReturn(false);
        when(token.containsClaim("clientId")).thenReturn(true);
        rejected();
    }

    @Test void onlyAccessTokensWithSubjectsAreAccepted() {
        when(token.getClaim("typ")).thenReturn("ID");
        rejected();
        when(token.getClaim("typ")).thenReturn("Bearer");
        when(token.getClaim("sub")).thenReturn(" ");
        rejected();
        when(token.getClaim("sub")).thenReturn(null);
        rejected();
    }
}
