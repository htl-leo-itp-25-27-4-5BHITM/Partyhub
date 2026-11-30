package at.htl.calendar;

import io.smallrye.config.ConfigMapping;
import io.smallrye.config.WithDefault;

import java.util.Optional;

@ConfigMapping(prefix = "partyhub.google-calendar")
interface GoogleCalendarConfig {
    @WithDefault("false")
    boolean enabled();
    Optional<String> clientId();
    Optional<String> clientSecret();
    Optional<String> encryptionKey();
    @WithDefault("http://localhost:8080/api/integrations/google-calendar/callback")
    String redirectUri();
    @WithDefault("Europe/Vienna")
    String timeZone();
    Optional<String> testProvider();
}
