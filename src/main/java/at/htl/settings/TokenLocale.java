package at.htl.settings;

import jakarta.enterprise.context.RequestScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.jwt.JsonWebToken;

import java.util.Optional;

/** The Keycloak `locale` claim of the validated access token (Keycloak code, e.g. "no"). */
@RequestScoped
public class TokenLocale {

    @Inject
    JsonWebToken jwt;

    public Optional<String> keycloakCode() {
        try {
            Object claim = jwt.getClaim("locale");
            String value = claim instanceof jakarta.json.JsonString json ? json.getString()
                    : claim instanceof String text ? text : null;
            return Optional.ofNullable(value).filter(s -> !s.isBlank());
        } catch (RuntimeException e) {
            // No bearer token (e.g. the dev-only header bypass): no claim.
            return Optional.empty();
        }
    }
}
