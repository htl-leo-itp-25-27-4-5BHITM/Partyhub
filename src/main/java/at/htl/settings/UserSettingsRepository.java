package at.htl.settings;

import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;

import java.util.Optional;

@ApplicationScoped
public class UserSettingsRepository {

    @Inject
    EntityManager entityManager;

    public Optional<UserSettings> findByUserId(Long userId) {
        return Optional.ofNullable(entityManager.find(UserSettings.class, userId));
    }

    /** Stores the user's preferences, creating the row on the first change. */
    @Transactional
    public UserSettings save(Long userId, UserSettingsDto dto) {
        UserSettings settings = findOrCreate(userId);
        settings.setTheme(dto.theme());
        return settings;
    }

    /** Replaces the Language & Region preferences; the theme is left as it is. */
    @Transactional
    public UserSettings saveLanguageRegion(Long userId, LanguageRegionDto dto) {
        UserSettings settings = findOrCreate(userId);
        settings.setLanguageRegion(dto.locale(), dto.formatRegion(), dto.dateFormat(), dto.timeFormat(),
                dto.numberRegion(), dto.weekStart());
        return settings;
    }

    /** Sets only the language, e.g. when post-login reconciliation adopts one. */
    @Transactional
    public UserSettings saveLocale(Long userId, String locale) {
        UserSettings settings = findOrCreate(userId);
        settings.setLocale(locale);
        return settings;
    }

    private UserSettings findOrCreate(Long userId) {
        return findByUserId(userId).orElseGet(() -> {
            UserSettings created = new UserSettings(userId);
            entityManager.persist(created);
            return created;
        });
    }
}
