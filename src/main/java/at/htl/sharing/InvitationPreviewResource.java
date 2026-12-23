package at.htl.sharing;

import at.htl.i18n.LocaleRegistry;
import at.htl.i18n.ServerMessages;
import at.htl.party.Party;
import at.htl.party.PartyRepository;
import io.quarkus.qute.Template;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Context;
import jakarta.ws.rs.core.HttpHeaders;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import org.eclipse.microprofile.config.inject.ConfigProperty;

import java.net.URI;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.format.FormatStyle;
import java.util.Locale;
import java.util.Map;

@ApplicationScoped
@Path("/")
public class InvitationPreviewResource {
    @Inject PartyRepository parties;
    @Inject PosterService posters;
    @Inject Template invitationPreview;
    @Inject ServerMessages messages;
    @Inject LocaleRegistry locales;

    @ConfigProperty(name = "partyhub.web.url")
    URI origin;

    @ConfigProperty(name = "partyhub.calendar.time-zone", defaultValue = "Europe/Vienna")
    ZoneId timeZone;

    @GET
    @Path("p/{id}")
    @Produces(MediaType.TEXT_HTML)
    public Response page(@PathParam("id") long id, @Context HttpHeaders headers, @QueryParam("lang") String lang) {
        // Even a signed-in host must only see what an anonymous crawler may cache.
        Party party = parties.getPartyByIdIfVisible(id, null);
        return party == null ? unavailable() : invitation(party, headers, lang);
    }

    @GET
    @Path("invite")
    @Produces(MediaType.TEXT_HTML)
    public Response privatePage(@Context HttpHeaders headers, @QueryParam("lang") String lang) {
        return invitation(null, headers, lang);
    }

    @GET
    @Path("og/party/{id}.jpg")
    @Produces("image/jpeg")
    public Response poster(@PathParam("id") long id) {
        Party party = parties.getPartyByIdIfVisible(id, null);
        return party == null ? unavailable() : image(party);
    }

    @GET
    @Path("og/invite.jpg")
    @Produces("image/jpeg")
    public Response privatePoster() {
        return image(null);
    }

    private Response image(Party party) {
        return Response.ok(posters.render(party), "image/jpeg")
                .header("Cache-Control", "no-store").build();
    }

    private Response unavailable() {
        return Response.status(404).header("Cache-Control", "no-store").build();
    }

    private Response invitation(Party party, HttpHeaders headers, String lang) {
        var available = messages.invitationLanguages();
        String language = headers.getAcceptableLanguages().stream()
                .flatMap(locale -> java.util.stream.Stream.of(locale.toLanguageTag(), locale.getLanguage()))
                .filter(available::containsKey).findFirst().orElse(locales.defaultLocale());
        var t = available.get(language);
        boolean restricted = party == null;
        String path = restricted ? "/invite" : "/p/" + party.getId();
        String poster = restricted ? "/og/invite.jpg"
                : "/og/party/" + party.getId() + ".jpg?v=" + posters.version(party);
        // A crawler's language can differ from both the sender's and the reader's.
        boolean localized = lang != null && available.containsKey(lang);
        String previewLanguage = localized ? lang : language;
        String previewPath = localized ? path + "?lang=" + lang : path;
        var preview = available.get(previewLanguage);
        String html = invitationPreview.data("t", t)
                .data("title", restricted ? t.get("invitation.private") : party.getTitle())
                .data("description", description(party, t))
                .data("translations", locales.completeLanguages().stream()
                        .map(entry -> messages.forLocale(entry.code(), Map.of()))
                        .map(texts -> Map.of("code", texts.getLocale(), "direction", texts.getDir(),
                                "label", texts.get("invitation.open"), "description", description(party, texts),
                                "heading", restricted ? texts.get("invitation.private") : ""))
                        .toList())
                .data("previewTitle", restricted ? preview.get("invitation.private") : party.getTitle())
                .data("previewDescription", description(party, preview))
                .data("url", origin.resolve(previewPath))
                .data("image", origin.resolve(poster))
                .data("poster", poster)
                .data("restricted", restricted)
                .data("destination", restricted ? "/notifications/notifications.html"
                        : "/advancedPartyInfos/advancedPartyInfos.html?id=" + party.getId())
                .render();
        return Response.ok(html, "text/html;charset=UTF-8")
                .header("Cache-Control", "no-store")
                .header("Referrer-Policy", "no-referrer")
                .header("Content-Security-Policy", "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'")
                .build();
    }

    private String description(Party party, ServerMessages.Texts texts) {
        if (party == null) return texts.get("invitation.privateHint");
        return DateTimeFormatter.ofLocalizedDateTime(FormatStyle.FULL, FormatStyle.SHORT)
                .withLocale(Locale.forLanguageTag(texts.getLocale())).format(party.getTime_start())
                + " · " + timeZone;
    }
}
