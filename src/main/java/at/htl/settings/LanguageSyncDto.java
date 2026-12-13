package at.htl.settings;

import jakarta.validation.constraints.Size;

/**
 * Post-login reconciliation input: the language a guest explicitly chose before signing in.
 * An unknown or incomplete value is ignored, as if absent.
 */
public record LanguageSyncDto(@Size(max = 35, message = "Guest language is too long") String guestLocale) {
}
