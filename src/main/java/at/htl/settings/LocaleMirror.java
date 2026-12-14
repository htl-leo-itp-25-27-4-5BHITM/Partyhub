package at.htl.settings;

import at.htl.i18n.LocaleRegistry;
import at.htl.security.KeycloakAccountService;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Observes;
import jakarta.enterprise.event.TransactionPhase;
import jakarta.inject.Inject;
import org.jboss.logging.Logger;

/**
 * Mirrors the account language to the Keycloak user attribute `locale` (write direction b,
 * design D7). Runs only after the account change committed; a Keycloak failure is logged and
 * repaired by the next post-login reconciliation, never rolled back into the account.
 */
@ApplicationScoped
public class LocaleMirror {

    /** Fired inside the transaction that changed (or confirmed) the account language. */
    public record Requested(String keycloakId, String locale) {
    }

    @Inject
    KeycloakAccountService keycloak;

    @Inject
    LocaleRegistry registry;

    @Inject
    Logger logger;

    void afterCommit(@Observes(during = TransactionPhase.AFTER_SUCCESS) Requested request) {
        if (request.keycloakId() == null || request.keycloakId().isBlank()) {
            return;
        }
        String keycloakCode = registry.complete(request.locale()).map(LocaleRegistry.Language::keycloakCode).orElse(null);
        try {
            keycloak.updateLocale(request.keycloakId(), keycloakCode);
        } catch (RuntimeException e) {
            logger.warnf("Could not mirror the account language to Keycloak; the next login retries: %s", e.getMessage());
        }
    }
}
