package partyhub.keycloak;

import jakarta.ws.rs.core.Response;
import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.util.ExistingUserInfo;
import org.keycloak.authentication.authenticators.broker.util.PostBrokerLoginConstants;
import org.keycloak.authentication.authenticators.broker.util.SerializedBrokeredIdentityContext;
import org.keycloak.broker.oidc.OIDCIdentityProvider;
import org.keycloak.broker.provider.BrokeredIdentityContext;
import org.keycloak.events.Errors;
import org.keycloak.models.FederatedIdentityModel;
import org.keycloak.models.KeycloakSession;
import org.keycloak.models.RealmModel;
import org.keycloak.models.UserModel;
import org.keycloak.representations.IDToken;
import org.keycloak.representations.JsonWebToken;

import java.util.Locale;

public final class GoogleAccountAuthenticator extends AbstractIdpAuthenticator {
    private static final String REGISTER_EMAIL_AUTHORITY = "partyhub-google-register-email-authority";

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
        String registrationAuthority = context.getAuthenticationSession().getAuthNote(REGISTER_EMAIL_AUTHORITY);
        if (registrationAuthority != null) {
            context.getAuthenticationSession().removeAuthNote(REGISTER_EMAIL_AUTHORITY);
            UserModel account = context.getUser();
            boolean googleHostsEmail = Boolean.parseBoolean(registrationAuthority);
            account.setEmailVerified(googleHostsEmail);
            if (!googleHostsEmail) {
                account.addRequiredAction(UserModel.RequiredAction.VERIFY_EMAIL);
            }
        }
        context.success();
    }

    @Override
    protected void authenticateImpl(AuthenticationFlowContext context,
                                    SerializedBrokeredIdentityContext serialized,
                                    BrokeredIdentityContext identity) {
        String alias = identity.getIdpConfig().getAlias();
        GoogleEmail googleEmail = verifiedEmail(identity);
        if (googleEmail == null || context.getRealm().isDuplicateEmailsAllowed()) {
            reject(context, "partyHubGoogleEmailUnverified");
            return;
        }

        String email = googleEmail.address();
        var users = context.getSession().users();
        RealmModel realm = context.getRealm();
        UserModel account = users.getUserByEmail(realm, email);
        if ("google-register".equals(alias)) {
            if (!realm.isRegistrationAllowed() || account != null || linkedAccount(context, identity, "google") != null) {
                reject(context, "partyHubGoogleRegistrationUnavailable");
                return;
            }
            context.getAuthenticationSession().setAuthNote(REGISTER_EMAIL_AUTHORITY,
                    Boolean.toString(googleEmail.authoritative()));
            context.success();
            return;
        }

        UserModel registeredWithGoogle = linkedAccount(context, identity, "google-register");
        if (registeredWithGoogle != null) {
            account = registeredWithGoogle;
        }
        if (!"google".equals(alias) || account == null || !account.isEnabled() ||
                users.getFederatedIdentity(realm, account, alias) != null) {
            reject(context, "partyHubGoogleAccountUnavailable");
            return;
        }

        if (registeredWithGoogle == null && users.getFederatedIdentity(realm, account, "google-register") != null) {
            reject(context, "partyHubGoogleAccountUnavailable");
            return;
        }

        if (registeredWithGoogle != null || googleEmail.authoritative() && account.isEmailVerified()) {
            context.setUser(account);
        } else {
            // Keycloak's broker password form validates the specific account selected here.
            ExistingUserInfo existing = new ExistingUserInfo(account.getId(), UserModel.EMAIL, email);
            context.getAuthenticationSession().setAuthNote(EXISTING_USER_INFO, existing.serialize());
        }
        context.success();
    }

    private UserModel linkedAccount(AuthenticationFlowContext context, BrokeredIdentityContext identity, String alias) {
        FederatedIdentityModel link = new FederatedIdentityModel(alias, identity.getId(), identity.getUsername(), null);
        return context.getSession().users().getUserByFederatedIdentity(context.getRealm(), link);
    }

    private record GoogleEmail(String address, boolean authoritative) {}

    private static GoogleEmail verifiedEmail(BrokeredIdentityContext identity) {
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
        boolean authoritative = email.toLowerCase(Locale.ROOT).endsWith("@gmail.com") ||
                hostedDomain instanceof String domain && !domain.isBlank();
        return new GoogleEmail(email, authoritative);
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
