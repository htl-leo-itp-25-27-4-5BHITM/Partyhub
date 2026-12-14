package at.htl.settings;

import at.htl.auth.CurrentUserResolver;
import at.htl.i18n.LocaleRegistry;
import at.htl.user.User;
import io.quarkus.security.Authenticated;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.transaction.Transactional;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.ws.rs.*;
import jakarta.ws.rs.core.MediaType;

/** The caller's own account preferences; there is no way to address another user. */
@Path("/api/me/settings")
@Authenticated
@Produces(MediaType.APPLICATION_JSON)
public class UserSettingsResource {

    @Inject
    UserSettingsRepository repository;

    @Inject
    CurrentUserResolver currentUserResolver;

    @Inject
    LocaleRegistry registry;

    @Inject
    TokenLocale tokenLocale;

    @Inject
    Event<LocaleMirror.Requested> localeMirror;

    @GET
    public UserSettingsDto get() {
        return repository.findByUserId(currentUserResolver.requireCurrentUserId())
                .map(UserSettingsDto::from)
                .orElseGet(UserSettingsDto::defaults);
    }

    @PUT
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public UserSettingsDto update(@Valid @NotNull(message = "Settings are required") UserSettingsDto dto) {
        return UserSettingsDto.from(repository.save(currentUserResolver.requireCurrentUserId(), dto));
    }

    @GET
    @Path("language-region")
    public LanguageRegionDto getLanguageRegion() {
        return repository.findByUserId(currentUserResolver.requireCurrentUserId())
                .map(settings -> LanguageRegionDto.from(settings, registry))
                .orElseGet(LanguageRegionDto::automatic);
    }

    /** Replaces the Language & Region preferences; the language is then mirrored to Keycloak. */
    @PUT
    @Path("language-region")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public LanguageRegionDto updateLanguageRegion(
            @Valid @NotNull(message = "Language and region settings are required") LanguageRegionDto dto) {
        User user = currentUserResolver.requireCurrentUser();
        UserSettings settings = repository.saveLanguageRegion(user.getId(), dto);
        localeMirror.fire(new LocaleMirror.Requested(user.getKeycloakId(), settings.getLocale()));
        return LanguageRegionDto.from(settings, registry);
    }

    /**
     * Post-login reconciliation (locale-sync spec). The account language wins; without one, the
     * token's `locale` claim (a choice made on a Keycloak page) and then the guest's explicit choice
     * are adopted. Keycloak is set back to the account language when they differ.
     */
    @POST
    @Path("language-region/sync")
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    public LanguageRegionDto syncLanguageRegion(@Valid LanguageSyncDto dto) {
        User user = currentUserResolver.requireCurrentUser();
        UserSettings settings = repository.findByUserId(user.getId()).orElse(null);
        String stored = settings == null ? null : registry.complete(settings.getLocale())
                .map(LocaleRegistry.Language::code).orElse(null);
        String claim = tokenLocale.keycloakCode()
                .flatMap(registry::completeByKeycloakCode)
                .map(LocaleRegistry.Language::code).orElse(null);

        if (stored != null) {
            if (!stored.equals(claim)) {
                localeMirror.fire(new LocaleMirror.Requested(user.getKeycloakId(), stored));
            }
        } else if (claim != null) {
            settings = repository.saveLocale(user.getId(), claim);
        } else {
            String guest = dto == null ? null : registry.complete(dto.guestLocale())
                    .map(LocaleRegistry.Language::code).orElse(null);
            if (guest != null) {
                settings = repository.saveLocale(user.getId(), guest);
                localeMirror.fire(new LocaleMirror.Requested(user.getKeycloakId(), guest));
            }
        }
        return settings == null ? LanguageRegionDto.automatic() : LanguageRegionDto.from(settings, registry);
    }
}
