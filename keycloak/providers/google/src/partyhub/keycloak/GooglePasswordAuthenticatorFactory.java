package partyhub.keycloak;

import org.keycloak.authentication.AuthenticationFlowContext;
import org.keycloak.authentication.AuthenticationFlowError;
import org.keycloak.authentication.Authenticator;
import org.keycloak.authentication.authenticators.broker.AbstractIdpAuthenticator;
import org.keycloak.authentication.authenticators.broker.IdpUsernamePasswordForm;
import org.keycloak.models.KeycloakSession;

public final class GooglePasswordAuthenticatorFactory extends GoogleAccountAuthenticatorFactory {
    @Override
    public Authenticator create(KeycloakSession session) {
        return new IdpUsernamePasswordForm(session) {
            @Override
            public void authenticate(AuthenticationFlowContext context) {
                if (requiresProof(context)) {
                    super.authenticate(context);
                } else if (context.getUser() != null) {
                    context.success();
                } else {
                    context.failure(AuthenticationFlowError.UNKNOWN_USER);
                }
            }

            @Override
            public void action(AuthenticationFlowContext context) {
                if (requiresProof(context)) {
                    super.action(context);
                } else {
                    context.failure(AuthenticationFlowError.INVALID_CREDENTIALS);
                }
            }

            private boolean requiresProof(AuthenticationFlowContext context) {
                return context.getAuthenticationSession()
                        .getAuthNote(AbstractIdpAuthenticator.EXISTING_USER_INFO) != null;
            }
        };
    }

    @Override
    public String getId() {
        return "partyhub-google-confirm-password";
    }

    @Override
    public String getDisplayType() {
        return "PartyHub password verification for Google";
    }

    @Override
    public String getHelpText() {
        return "Verifies the password of the matching account when Google cannot prove mailbox ownership.";
    }
}
