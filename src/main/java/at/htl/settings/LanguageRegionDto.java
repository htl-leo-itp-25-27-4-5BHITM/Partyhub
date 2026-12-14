package at.htl.settings;

import at.htl.i18n.LocaleRegistry;
import at.htl.validation.SupportedLocale;
import jakarta.validation.constraints.Pattern;

/**
 * Language & Region preferences. Every field is optional; null means "Automatic". PUT replaces
 * all six fields.
 */
public record LanguageRegionDto(
        @SupportedLocale(message = "Language is not supported") String locale,
        @Pattern(regexp = "[A-Z]{2}", message = "Region must be an ISO 3166-1 alpha-2 code") String formatRegion,
        DateFormat dateFormat,
        TimeFormat timeFormat,
        @Pattern(regexp = "[A-Z]{2}", message = "Number region must be an ISO 3166-1 alpha-2 code") String numberRegion,
        WeekStart weekStart) {

    /**
     * A stored language that is no longer complete (set back to incomplete in the registry)
     * reads as Automatic, so a client re-sending it is never rejected.
     */
    public static LanguageRegionDto from(UserSettings settings, LocaleRegistry registry) {
        return new LanguageRegionDto(registry.isComplete(settings.getLocale()) ? settings.getLocale() : null,
                settings.getFormatRegion(), settings.getDateFormat(), settings.getTimeFormat(),
                settings.getNumberRegion(), settings.getWeekStart());
    }

    public static LanguageRegionDto automatic() {
        return new LanguageRegionDto(null, null, null, null, null, null);
    }
}
