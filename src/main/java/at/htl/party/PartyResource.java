package at.htl.party;

import java.io.IOException;
import java.util.List;
import java.util.Map;

import at.htl.auth.CurrentUserResolver;
import at.htl.validation.SupportedLocale;
import at.htl.media.FileUploadInput;
import at.htl.media.ImageOptimizer;
import at.htl.media.ImageType;
import at.htl.media.MediaRepository;
import io.quarkus.security.Authenticated;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.PUT;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;

import org.jboss.resteasy.reactive.RestForm;
import org.jboss.resteasy.reactive.PartType;
import org.jboss.resteasy.reactive.multipart.FileUpload;

@ApplicationScoped
@Path("/api/parties")
public class PartyResource {

    @Inject
    PartyRepository partyRepository;

    @Inject
    MediaRepository mediaRepository;


    @Inject
    CurrentUserResolver currentUserResolver;

    @Inject
    EntityManager em;

    @Inject
    PartySocialService partySocialService;

    @Inject
    PartyRecommendationService recommendations;

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Path("")
    @Transactional
    public Response getParties(
            @QueryParam("q") String q,
            @QueryParam("language") @jakarta.validation.constraints.Size(max = 64)
            List<@SupportedLocale(contentLanguage = true) String> contentLanguages,
            @QueryParam("theme") String theme,
            @QueryParam("date_from") @jakarta.validation.constraints.Size(max=32) String dateFrom,
            @QueryParam("date_to") @jakarta.validation.constraints.Size(max=32) String dateTo,
            @QueryParam("sort") @jakarta.validation.constraints.Pattern(regexp="(?i)asc|desc") String sort,
            @QueryParam("user_age") Integer userAge,
            @QueryParam("free") Boolean free,
            @QueryParam("user_latitude") Double userLatitude,
            @QueryParam("user_longitude") Double userLongitude,
            @QueryParam("distance") Integer distanceKm,
            @QueryParam("limit") Integer limit,
            @QueryParam("offset") Integer offset,
            @QueryParam("include_past") Boolean includePast) {
        
        Long actualUserId = currentUserResolver.currentUserIdIfAuthenticated().orElse(null);

        if (userLatitude != null && userLongitude == null) {
            return Response.status(400).entity(at.htl.validation.ApiError.legacy("location_longitude_required", "user_longitude is required when user_latitude is provided")).build();
        }
        if (userLongitude != null && userLatitude == null) {
            return Response.status(400).entity(at.htl.validation.ApiError.legacy("location_latitude_required", "user_latitude is required when user_longitude is provided")).build();
        }
        if (distanceKm != null && distanceKm < 0) {
            return Response.status(400).entity(at.htl.validation.ApiError.legacy("distance_invalid", "distance must be a positive number")).build();
        }
        if (distanceKm != null && (userLatitude == null || userLongitude == null)) {
            return Response.status(400).entity(at.htl.validation.ApiError.legacy("location_required_for_distance", "user_latitude and user_longitude are required for distance filter")).build();
        }

        try {
            FilterParams filters = new FilterParams(q, contentLanguages, theme, userAge, free, userLatitude, userLongitude, distanceKm, limit, offset);
            List<Party> parties = partyRepository.findVisibleParties(filters, actualUserId, dateFrom, dateTo, sort,
                    Boolean.TRUE.equals(includePast) && actualUserId != null);
            partySocialService.enrichVisibleParties(parties, actualUserId, false);
            return Response.ok(parties).header("Cache-Control", "private, no-store").build();
        } catch (IllegalArgumentException | java.time.DateTimeException e) {
            return at.htl.validation.InputExceptionMappers.invalid();
        }
    }

    @GET
    @Authenticated
    @Transactional
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/recommended")
    public Response recommendedParties(
            @QueryParam("q") String q,
            @QueryParam("language") @jakarta.validation.constraints.Size(max = 64)
            List<@SupportedLocale(contentLanguage = true) String> contentLanguages,
            @QueryParam("theme") String theme,
            @QueryParam("date_from") @jakarta.validation.constraints.Size(max=32) String dateFrom,
            @QueryParam("date_to") @jakarta.validation.constraints.Size(max=32) String dateTo,
            @QueryParam("user_age") Integer userAge,
            @QueryParam("free") Boolean free,
            @QueryParam("user_latitude") Double userLatitude,
            @QueryParam("user_longitude") Double userLongitude,
            @QueryParam("distance") Integer distanceKm,
            @QueryParam("limit") Integer limit,
            @QueryParam("offset") Integer offset) {
        Long viewerId = currentUserResolver.requireCurrentUserId();
        FilterParams filters;
        List<Party> candidates;
        try {
            filters = new FilterParams(q, contentLanguages, theme, userAge, free, userLatitude, userLongitude,
                    distanceKm, limit, offset);
            if (distanceKm != null && !filters.hasLocationFilter()) {
                return at.htl.validation.InputExceptionMappers.invalid();
            }
            candidates = partyRepository.recommendationCandidates(filters, viewerId, dateFrom, dateTo);
        } catch (IllegalArgumentException | java.time.DateTimeException e) {
            return at.htl.validation.InputExceptionMappers.invalid();
        }
        partySocialService.enrichVisibleParties(candidates, viewerId, false);
        List<Party> ranked = recommendations.rank(candidates, viewerId, userLatitude, userLongitude);
        List<Party> page = ranked.stream().skip(offset == null ? 0 : offset)
                .limit(limit == null ? 50 : limit).toList();
        return Response.ok(page).header("Cache-Control", "private, no-store").build();
    }

    @POST
    @Transactional
    @Consumes(MediaType.APPLICATION_JSON)
    @Produces(MediaType.APPLICATION_JSON)
    @Path("")
    @Authenticated
    public Response createParty(@jakarta.validation.constraints.NotNull @Valid @jakarta.validation.groups.ConvertGroup(from=jakarta.validation.groups.Default.class, to=at.htl.validation.OnCreate.class) PartyCreateDto partyCreateDto) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.addParty(partyCreateDto, actualUserId);
    }

    @GET
    @Transactional
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}")
    public Response getParty(
            @PathParam("id") @jakarta.validation.constraints.Positive Long id) {
        Long actualUserId = currentUserResolver.currentUserIdIfAuthenticated().orElse(null);
        Party party = partyRepository.getPartyByIdIfVisible(id, actualUserId);

        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        return Response.ok().entity(party).build();
    }

    @DELETE
    @Transactional
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}")
    @Authenticated
    public Response removeParty(@PathParam("id") @jakarta.validation.constraints.Positive Long id) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.removeParty(id, actualUserId);
    }

    @PUT
    @Produces(MediaType.APPLICATION_JSON)
    @Consumes(MediaType.APPLICATION_JSON)
    @Transactional
    @Path("/{id}")
    @Authenticated
    public Response updatePartyPut(@PathParam("id") @jakarta.validation.constraints.Positive Long id,
                                   @jakarta.validation.constraints.NotNull @Valid PartyCreateDto partyCreateDto) {
        if (partyCreateDto == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("payload_missing", "Payload missing"))
                    .build();
        }
        
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.updateParty(id, partyCreateDto, actualUserId);
    }

    @PUT
    @Path("/device-token")
    @Transactional
    @Authenticated
    public Response updateToken(@QueryParam("token") @jakarta.validation.constraints.NotNull @jakarta.validation.constraints.Pattern(regexp="[a-fA-F0-9]{64}") String token) {
        Long userId = currentUserResolver.requireCurrentUserId();
        if (userId == null || token == null) {
            return Response.status(400).entity("User ID or Token missing").build();
        }
        
        em.createNativeQuery("UPDATE users SET device_token = :token WHERE id = :id")
          .setParameter("token", token)
          .setParameter("id", userId)
          .executeUpdate();
          
        return Response.ok().build();
    }

    @POST
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}/join")
    @Authenticated
    public Response joinParty(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.attendParty(partyId, actualUserId);
    }

    @DELETE
    @Produces(MediaType.APPLICATION_JSON)
    @Transactional
    @Path("/{id}/join")
    @Authenticated
    public Response leaveParty(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.leaveParty(partyId, actualUserId);
    }
    
    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}/join/status")
    @Authenticated
    public Response joinStatus(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.attendStatus(partyId, actualUserId);
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}/invited-members")
    @Authenticated
    public Response invitedMembers(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.getInvitedMembers(partyId, actualUserId);
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}/joined-members")
    @Authenticated
    public Response joinedMembers(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        return partyRepository.getJoinedMembers(partyId, actualUserId);
    }

    @GET
    @Produces(MediaType.APPLICATION_JSON)
    @Path("/{id}/invitation-stats")
    @Authenticated
    public Response invitationStats(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();
        InvitationStatsDto stats = partyRepository.getInvitationStats(partyId, actualUserId);
        if (stats == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        return Response.ok(stats).build();
    }

    @POST
    @Path("/{partyId}/media/upload")
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    @Transactional
    @Authenticated
    public Response upload(@jakarta.validation.constraints.NotNull @Valid FileUploadInput input,
                           @PathParam("partyId") @jakarta.validation.constraints.Positive long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();

        if (actualUserId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }
        return mediaRepository.upload(input, partyId, actualUserId);
    }

    @GET
    @Path("/{id}/can-edit")
    @Produces(MediaType.APPLICATION_JSON)
    @Authenticated
    public Response canEditParty(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long actualUserId = currentUserResolver.requireCurrentUserId();

        if (actualUserId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = partyRepository.getPartyByIdIfVisible(partyId, actualUserId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("party_not_found", "Party not found"))
                    .build();
        }

        boolean canEdit = party.getHost_user() != null &&
                party.getHost_user().getId().equals(actualUserId);

        return Response.ok(Map.of(
                "canEdit", canEdit,
                "role", canEdit ? "owner" : "attendee",
                "partyId", partyId,
                "userId", actualUserId
        )).build();
    }

    @POST
    @Path("")
    @Transactional
    @Authenticated
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    public Response createPartyWithCover(
            @RestForm("party") @PartType(MediaType.APPLICATION_JSON)
            @jakarta.validation.constraints.NotNull @Valid
            @jakarta.validation.groups.ConvertGroup(to = at.htl.validation.OnCreate.class) PartyCreateDto party,
            @RestForm("cover") FileUpload cover) {
        return savePartyWithCover(null, party, cover);
    }

    @PUT
    @Path("/{id}")
    @Transactional
    @Authenticated
    @Consumes(MediaType.MULTIPART_FORM_DATA)
    @Produces(MediaType.APPLICATION_JSON)
    public Response updatePartyWithCover(
            @PathParam("id") @jakarta.validation.constraints.Positive Long id,
            @RestForm("party") @PartType(MediaType.APPLICATION_JSON)
            @jakarta.validation.constraints.NotNull @Valid PartyCreateDto party,
            @RestForm("cover") FileUpload cover) {
        return savePartyWithCover(id, party, cover);
    }

    private Response savePartyWithCover(Long id, PartyCreateDto party, FileUpload cover) {
        if (cover == null || cover.size() == 0 || cover.size() > ImageType.MAX_FILE_SIZE) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("image_too_large", "Choose an image up to 5 MiB.")).build();
        }
        Long callerId = currentUserResolver.requireCurrentUserId();
        if (id != null) {
            Party existing = em.find(Party.class, id);
            if (existing == null) return Response.status(Response.Status.NOT_FOUND).build();
            if (existing.getHost_user() == null || !callerId.equals(existing.getHost_user().getId())) {
                return Response.status(Response.Status.FORBIDDEN).build();
            }
        }
        PartyCoverPhoto photo = new PartyCoverPhoto();
        try {
            var result = ImageOptimizer.process(cover.uploadedFile(), ImageOptimizer.Purpose.COVER);
            if (result.isEmpty()) {
                return Response.status(Response.Status.BAD_REQUEST)
                        .entity(at.htl.validation.ApiError.legacy("image_type_unsupported", "Choose a valid JPEG, PNG, GIF or WebP image.")).build();
            }
            photo.contentType = result.get().full().type().mediaType();
            photo.imageBytes = result.get().full().bytes();
            if (result.get().preview() != null) {
                photo.previewType = result.get().preview().type().mediaType();
                photo.previewBytes = result.get().preview().bytes();
            }
        } catch (IOException e) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("image_unreadable", "The uploaded image could not be read.")).build();
        }

        Response response = id == null
                ? partyRepository.addParty(party, callerId)
                : partyRepository.updateParty(id, party, callerId);
        if (response.getStatusInfo().getFamily() != Response.Status.Family.SUCCESSFUL) {
            return response;
        }

        if (id == null) {
            String location = response.getLocation().getPath();
            photo.partyId = Long.valueOf(location.substring(location.lastIndexOf('/') + 1));
        } else {
            // Serialize replacements even when the update leaves the party fields unchanged.
            em.find(Party.class, id, LockModeType.PESSIMISTIC_WRITE);
            photo.partyId = id;
        }
        em.merge(photo);
        if (id != null) {
            em.flush();
            em.refresh((Party) response.getEntity());
        }
        return response;
    }

    record CoverImage(byte[] bytes, String type) {}

    @GET
    @Path("/{id}/cover")
    @Transactional
    public Response getPartyCover(@PathParam("id") @jakarta.validation.constraints.Positive long id,
                                  @QueryParam("variant") String variant) {
        Long callerId = currentUserResolver.currentUserIdIfAuthenticated().orElse(null);
        if (partyRepository.getPartyByIdIfVisible(id, callerId) == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        // A card fetch should not transfer the full bytea column from PostgreSQL.
        String query = "preview".equals(variant)
                ? "select coalesce(c.previewBytes, c.imageBytes), coalesce(c.previewType, c.contentType) from PartyCoverPhoto c where c.partyId = :id"
                : "select c.imageBytes, c.contentType from PartyCoverPhoto c where c.partyId = :id";
        var photos = em.createQuery(query, CoverImage.class).setParameter("id", id).getResultList();
        if (photos.isEmpty()) return Response.status(Response.Status.NOT_FOUND).build();
        CoverImage photo = photos.getFirst();
        return Response.ok(photo.bytes(), photo.type())
                .header("X-Content-Type-Options", "nosniff")
                .header("Cache-Control", "private, no-store")
                .build();
    }

    @GET
    @Path("/{id}/media")
    @Produces(MediaType.APPLICATION_JSON)
    @Transactional
    public Response getPartyMedia(@PathParam("id") @jakarta.validation.constraints.Positive Long partyId) {
        Long callerId = currentUserResolver.currentUserIdIfAuthenticated().orElse(null);
        Party party = partyRepository.getPartyByIdIfVisible(partyId, callerId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        if (!mediaRepository.hasGalleryAccess(party, callerId)) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(at.htl.validation.ApiError.legacy("gallery_members_only", "Join the party to see the gallery"))
                    .build();
        }
        return Response.ok().entity(mediaRepository.getMediaByParty(partyId, callerId)).build();
    }
}
