package partyhub.keycloak;

import jakarta.ws.rs.core.Response;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.PostBrokerLoginConstants;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.oidc.OIDCIdentityProvider;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.events.Errors;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.representations.IDToken;
import org.keycloak.representations.JsonWebToken;

import java.util.Locale;

public final class GoogleAccountAuthenticator extends AbstractIdpAuthenticator {
    @Override
    public void authenticate(AuthenticationFlowContext context) {
        if (context.getAuthenticationSession().getAuthNote(PostBrokerLoginConstants.PBL_BROKERED_IDENTITY_CONTEXT) == null) {
            super.authenticate(context);
            return;
        }

        // The optional OTP subflow can be skipped, so the brokered user must explicitly
        // satisfy the post-login flow before Keycloak evaluates the OTP condition.
        if (context.getUser() == null || !context.getUser().isEnabled()) {
            reject(context, "partyHubGoogleAccountUnavailable");
            return;
        }
        context.success();
    }

    @Override
    protected void authenticateImpl(AuthenticationFlowContext context,
                                    SerializedBrokeredIdentityContext serialized,
                                    BrokeredIdentityContext identity) {
        String alias = identity.getIdpConfig().getAlias();
        String email = verifiedEmail(identity);
        if (email == null || context.getRealm().isDuplicateEmailsAllowed()) {
            reject(context, "partyHubGoogleEmailUnverified");
            return;
        }

        UserModel account = context.getSession().users().getUserByEmail(context.getRealm(), email);
        if ("google-register".equals(alias)) {
            if (!context.getRealm().isRegistrationAllowed() || account != null) {
                reject(context, "partyHubGoogleRegistrationUnavailable");
                return;
            }
            context.success();
            return;
        }

        if (!"google".equals(alias) || account == null || !account.isEnabled() ||
                !account.isEmailVerified() ||
                context.getSession().users().getFederatedIdentity(context.getRealm(), account, alias) != null) {
            reject(context, "partyHubGoogleAccountUnavailable");
            return;
        }

        context.setUser(account);
        context.success();
    }

    private static String verifiedEmail(BrokeredIdentityContext identity) {
        Object token = identity.getContextData().get(OIDCIdentityProvider.VALIDATED_ID_TOKEN);
        if (!"true".equals(identity.getIdpConfig().getConfig().get("validateSignature")) ||
                !(token instanceof JsonWebToken claims) ||
                !("https://accounts.google.com".equals(claims.getIssuer()) ||
                        "accounts.google.com".equals(claims.getIssuer()))) {
            return null;
        }

        Object emailClaim = claims.getOtherClaims().get(IDToken.EMAIL);
        if (!(emailClaim instanceof String email) || !email.equalsIgnoreCase(identity.getEmail()) ||
                !identity.getId().equals(claims.getSubject()) ||
                !Boolean.TRUE.equals(claims.getOtherClaims().get(IDToken.EMAIL_VERIFIED))) {
            return null;
        }

        // Google is authoritative for Gmail and hosted Workspace addresses.
        Object hostedDomain = claims.getOtherClaims().get("hd");
        if (email.toLowerCase(Locale.ROOT).endsWith("@gmail.com") ||
                hostedDomain instanceof String domain && !domain.isBlank()) {
            return email;
        }
        return null;
    }

    private void reject(AuthenticationFlowContext context, String message) {
        sendFailureChallenge(context, Response.Status.BAD_REQUEST, Errors.IDENTITY_PROVIDER_ERROR,
                message, AuthenticationFlowError.IDENTITY_PROVIDER_ERROR);
    }

    @Override
    protected void actionImpl(AuthenticationFlowContext context,
                              SerializedBrokeredIdentityContext serialized,
                              BrokeredIdentityContext identity) {
        authenticateImpl(context, serialized, identity);
    }

    @Override
    public boolean requiresUser() {
        return false;
    }

    @Override
    public boolean configuredFor(KeycloakSession session, RealmModel realm, UserModel user) {
        return false;
    }
}
