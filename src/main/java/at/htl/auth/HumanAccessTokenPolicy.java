package at.htl.auth;

import io.quarkus.security.AuthenticationFailedException;
import io.quarkus.security.identity.AuthenticationRequestContext;
import io.quarkus.security.identity.SecurityIdentity;
import io.quarkus.security.identity.SecurityIdentityAugmentor;
import io.smallrye.mutiny.Uni;
import jakarta.enterprise.context.ApplicationScoped;
import org.eclipse.microprofile.jwt.JsonWebToken;

/** Runs after SmallRye signature, issuer, expiration and audience verification, before role checks. */
@ApplicationScoped
public class HumanAccessTokenPolicy implements SecurityIdentityAugmentor {
    @Override
    public Uni<SecurityIdentity> augment(SecurityIdentity identity, AuthenticationRequestContext context) {
        if (identity.getPrincipal() instanceof JsonWebToken token && !isHumanAccessToken(token)) {
            return Uni.createFrom().failure(new AuthenticationFailedException());
        }
        return Uni.createFrom().item(identity);
    }

    static boolean isHumanAccessToken(JsonWebToken token) {
        Object subject = token.getClaim("sub");
        Object client = token.getClaim("azp");
        // Both public clients use authorization code + PKCE and have service accounts disabled.
        return subject instanceof String value && !value.isBlank()
                && token.getAudience() != null && token.getAudience().contains("partyhub-api")
                && "Bearer".equals(token.getClaim("typ"))
                && ("frontend".equals(client) || "partyhub-ios".equals(client))
                && !token.containsClaim("client_id")
                && !token.containsClaim("clientId");
    }
}
