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
    public Response page(@PathParam("id") long id, @Context HttpHeaders headers) {
        // Even a signed-in host must only see what an anonymous crawler may cache.
        Party party = parties.getPartyByIdIfVisible(id, null);
        return party == null ? unavailable() : invitation(party, headers);
    }

    @GET
    @Path("invite")
    @Produces(MediaType.TEXT_HTML)
    public Response privatePage(@Context HttpHeaders headers) {
        return invitation(null, headers);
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

    private Response invitation(Party party, HttpHeaders headers) {
        String language = headers.getAcceptableLanguages().stream()
                .flatMap(locale -> java.util.stream.Stream.of(locale.toLanguageTag(), locale.getLanguage()))
                .filter(locales::isComplete).findFirst().orElse(locales.defaultLocale());
        var t = messages.forLocale(language, Map.of());
        boolean restricted = party == null;
        String path = restricted ? "/invite" : "/p/" + party.getId();
        String poster = restricted ? "/og/invite.jpg"
                : "/og/party/" + party.getId() + ".jpg?v=" + posters.version(party);
        String description = restricted ? t.get("invitation.privateHint")
                : DateTimeFormatter.ofLocalizedDateTime(FormatStyle.FULL, FormatStyle.SHORT)
                        .withLocale(Locale.forLanguageTag(language)).format(party.getTime_start())
                        + " · " + timeZone;
        String html = invitationPreview.data("t", t)
                .data("title", restricted ? t.get("invitation.private") : party.getTitle())
                .data("description", description)
                .data("url", origin.resolve(path))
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
}
