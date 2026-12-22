package at.htl.notification;

import at.htl.i18n.ServerMessages;
import at.htl.party.Party;
import at.htl.user.User;
import at.htl.validation.MailInput;
import io.quarkus.mailer.Mail;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.net.URI;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

@ApplicationScoped
public class RecommendationEmail {
    @Inject ServerMessages messages;
    @Inject MailInput mailInput;

    @ConfigProperty(name = "partyhub.web.url")
    URI webUrl;

    @ConfigProperty(name = "partyhub.notifications.email.from", defaultValue = "noreply@partyhub.at")
    String emailFrom;

    public Mail compose(User user, List<Party> parties, String unsubscribeUrl) {
        String name = user.getDisplayName() != null ? user.getDisplayName() : user.getUsername();
        var texts = messages.forUser(user, Map.of("name", Objects.toString(name, "")));
        String subject = texts.get("mail.digest.subject");
        URI unsubscribe = URI.create(unsubscribeUrl);
        if (parties.isEmpty() || !mailInput.accepts(user.getEmail(), subject)
                || unsubscribe.getHost() == null || unsubscribe.getUserInfo() != null
                || !("https".equals(unsubscribe.getScheme()) || "http".equals(unsubscribe.getScheme()))) {
            throw new IllegalArgumentException("Invalid party recommendation email");
        }

        var dates = DateTimeFormatter.ofLocalizedDateTime(FormatStyle.MEDIUM, FormatStyle.SHORT)
                .withLocale(Locale.forLanguageTag(texts.getLocale()));
        var body = new StringBuilder(texts.get("mail.greeting"))
                .append("\n\n").append(texts.get("mail.digest.intro")).append("\n\n");
        for (Party party : parties) {
            URI details = webUrl.resolve("/advancedPartyInfos/advancedPartyInfos.html?id=" + party.getId());
            body.append(party.getTitle()).append(" — ").append(dates.format(party.getTime_start()))
                    .append('\n').append(texts.get("mail.digest.reason." + party.getRecommendationReason()))
                    .append('\n').append(details.toASCIIString()).append("\n\n");
        }
        body.append(texts.get("mail.digest.closing")).append('\n').append(texts.get("mail.digest.signature"))
                .append("\n\n").append(texts.get("mail.digest.unsubscribe")).append('\n').append(unsubscribe.toASCIIString());

        Mail mail = Mail.withText(user.getEmail(), subject, body.toString()).setFrom(emailFrom);
        // RFC 8058 one-click requests require HTTPS. Local HTTP still gets the visible link.
        if ("https".equals(unsubscribe.getScheme())) {
            mail.addHeader("List-Unsubscribe", "<" + unsubscribe.toASCIIString() + ">")
                    .addHeader("List-Unsubscribe-Post", "List-Unsubscribe=One-Click");
        }
        return mail;
    }
}
