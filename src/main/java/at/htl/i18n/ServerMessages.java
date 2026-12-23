package at.htl.i18n;

import at.htl.settings.UserSettings;
import at.htl.settings.UserSettingsRepository;
import at.htl.user.User;
import io.quarkus.qute.TemplateData;
import jakarta.annotation.PostConstruct;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.jboss.logging.Logger;

import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Texts the backend sends (e-mails, push) in the recipient's language: classpath
 * i18n/server for complete languages and i18n/invitations for invitation-only translations,
 * falling back to English per key. Placeholders are named ({name}); values are inserted as
 * plain text, so HTML templates escape them together with the sentence.
 */
@ApplicationScoped
public class ServerMessages {

    private static final Pattern PLACEHOLDER = Pattern.compile("\\{(\\w+)}");

    @Inject
    LocaleRegistry registry;

    @Inject
    UserSettingsRepository settingsRepository;

    @Inject
    Logger logger;

    private final Map<String, Properties> bundles = new HashMap<>();

    private Map<String, Texts> invitationLanguages;

    @PostConstruct
    void load() {
        for (LocaleRegistry.Language language : registry.registeredLanguages()) {
            String folder = language.complete() ? "server" : "invitations";
            String path = "i18n/" + folder + "/messages_" + language.code() + ".properties";
            try (InputStream in = Thread.currentThread().getContextClassLoader().getResourceAsStream(path)) {
                if (in == null) {
                    continue;
                }
                Properties properties = new Properties();
                properties.load(new InputStreamReader(in, StandardCharsets.UTF_8));
                bundles.put(language.code(), properties);
            } catch (IOException e) {
                throw new UncheckedIOException("Could not read " + path, e);
            }
        }
        invitationLanguages = loadInvitationLanguages();
        if (!bundles.containsKey(registry.defaultLocale())) {
            throw new IllegalStateException("Missing server messages for the default language " + registry.defaultLocale());
        }
    }

    /** The recipient's stored language if it is complete and has server texts, otherwise English. */
    public String localeOf(User user) {
        return localeOf(user == null ? null : user.getId());
    }

    public String localeOf(Long userId) {
        if (userId == null) {
            return registry.defaultLocale();
        }
        return settingsRepository.findByUserId(userId)
                .map(UserSettings::getLocale)
                .filter(registry::isComplete)
                .filter(bundles::containsKey)
                .orElse(registry.defaultLocale());
    }

    public Texts forUser(User user, Map<String, ?> params) {
        return forLocale(localeOf(user), params);
    }

    /** Texts in one language; `params` fill the placeholders of every text. */
    public Texts forLocale(String locale, Map<String, ?> params) {
        String code = registry.isComplete(locale) && bundles.containsKey(locale) ? locale : registry.defaultLocale();
        String dir = registry.complete(code).map(LocaleRegistry.Language::dir).orElse("ltr");
        return new Texts(this, code, dir, params == null ? Map.of() : params);
    }

    public Map<String, Texts> invitationLanguages() {
        return invitationLanguages;
    }

    /** A partial translation is usable here only when the entire invitation is translated. */
    private Map<String, Texts> loadInvitationLanguages() {
        Map<String, Texts> available = new HashMap<>();
        for (var language : registry.registeredLanguages()) {
            Properties bundle = bundles.get(language.code());
            if (bundle != null && (language.complete() || (bundle.containsKey("invitation.private")
                    && bundle.containsKey("invitation.privateHint") && bundle.containsKey("invitation.open")))) {
                available.put(language.code(), new Texts(this, language.code(), language.dir(), Map.of()));
            }
        }
        return Map.copyOf(available);
    }

    private String raw(String locale, String key) {
        String value = bundles.get(locale).getProperty(key);
        if (value == null && !locale.equals(registry.defaultLocale())) {
            value = bundles.get(registry.defaultLocale()).getProperty(key);
        }
        if (value == null) {
            logger.warnf("Missing server message %s", key);
            return key;
        }
        return value;
    }

    /** Texts of one language, used from Java and from Qute templates as {t.get('key')}. */
    @TemplateData
    public static final class Texts {
        private final ServerMessages messages;
        private final String locale;
        private final String dir;
        private final Map<String, ?> params;

        Texts(ServerMessages messages, String locale, String dir, Map<String, ?> params) {
            this.messages = messages;
            this.locale = locale;
            this.dir = dir;
            this.params = params;
        }

        public String getLocale() {
            return locale;
        }

        public String getDir() {
            return dir;
        }

        public String get(String key) {
            return format(key, params);
        }

        /** The text for `key` with its placeholders filled from `values` (then the shared params). */
        public String format(String key, Map<String, ?> values) {
            String text = messages.raw(locale, key);
            Matcher matcher = PLACEHOLDER.matcher(text);
            StringBuilder out = new StringBuilder();
            while (matcher.find()) {
                String name = matcher.group(1);
                Object value = values != null && values.containsKey(name) ? values.get(name) : params.get(name);
                matcher.appendReplacement(out, Matcher.quoteReplacement(value == null ? "" : String.valueOf(value)));
            }
            matcher.appendTail(out);
            return out.toString();
        }

        /** Translated label of an enum value, e.g. label("enum.reportCategory", SPAM). */
        public String label(String prefix, Enum<?> value) {
            return value == null ? "" : format(prefix + "." + value.name(), Map.of());
        }
    }
}
