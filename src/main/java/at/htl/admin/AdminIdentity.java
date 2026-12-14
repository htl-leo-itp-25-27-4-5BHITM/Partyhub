package at.htl.admin;

import io.quarkus.security.identity.SecurityIdentity;
import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.jwt.JsonWebToken;

/**
 * The acting admin, recorded on admin actions. Admins have no PartyHub user row, so they are identified by
 * their token subject (stable) and their username (readable, as it was at the time).
 */
@RequestScoped
public class AdminIdentity {

    @Inject
    SecurityIdentity securityIdentity;

    public String subject() {
        if (securityIdentity.getPrincipal() instanceof JsonWebToken token && token.getSubject() != null) {
            return token.getSubject();
        }
        return securityIdentity.getPrincipal().getName();
    }

    /** The admin's access token, for reading their own account at Keycloak; null without a token login. */
    public String accessToken() {
        return securityIdentity.getPrincipal() instanceof JsonWebToken token ? token.getRawToken() : null;
    }

    public String username() {
        if (securityIdentity.getPrincipal() instanceof JsonWebToken token) {
            Object username = token.getClaim("preferred_username");
            if (username != null) {
                return username.toString();
            }
        }
        return securityIdentity.getPrincipal().getName();
    }
}
