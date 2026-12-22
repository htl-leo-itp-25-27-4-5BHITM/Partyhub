package at.htl.party;

import at.htl.notificationsettings.NotificationCategory;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import at.htl.history.AttendanceEventType;
import at.htl.history.HistoryRecorder;
import at.htl.location.Location;
import at.htl.media.ImageFiles;
import at.htl.bringalong.BringAlongChanged;
import at.htl.bringalong.BringAlongService;
import at.htl.user.User;
import at.htl.invitation.Invitation;
import at.htl.notification.Notification;
import at.htl.notification.NotificationRepository;
import at.htl.notification.OutOfAppNotificationService;
import at.htl.follow.FollowRepository;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.enterprise.event.Event;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.BadRequestException;
import jakarta.ws.rs.QueryParam;
import jakarta.ws.rs.core.Response;
import jakarta.ws.rs.core.UriBuilder;

@ApplicationScoped
@Transactional
public class PartyRepository {

    @Inject
    ImageFiles imageFiles;

    @Inject
    BringAlongService bringAlongService;

    @Inject
    Event<BringAlongChanged> bringAlongChanged;

    @Inject
    EntityManager entityManager;

    @Inject
    at.htl.moderation.SuspensionRepository suspensions;

    @Inject
    NotificationRepository notificationRepository;

    @Inject
    OutOfAppNotificationService outOfAppNotificationService;

    @Inject
    FollowRepository followRepository;

    @Inject
    HistoryRecorder historyRecorder;

    @Inject
    at.htl.block.BlockRepository blockRepository;

    // Removes a party's previous address row once nothing uses it (account and party deletion, address edits).
    @Inject
    at.htl.location.LocationRepository locationRepository;

    private static final DateTimeFormatter PARTY_DTF = DateTimeFormatter.ofPattern("dd.MM.yyyy HH:mm");
    private static final String INVITATION_PENDING = "PENDING";
    private static final String INVITATION_ACCEPTED = "ACCEPTED";
    private static final String INVITATION_DECLINED = "DECLINED";

    public List<Party> getParties() {
        return entityManager.createQuery("SELECT p FROM Party p", Party.class).getResultList();
    }

    public List<Party> getPartiesByUser(Long userId) {
        if (userId == null) {
            return entityManager.createQuery(
                    "SELECT DISTINCT p FROM Party p WHERE p.visibility = 'PUBLIC' ORDER BY p.time_start DESC",
                    Party.class)
                    .getResultList();
        }

        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return entityManager.createQuery(
                    "SELECT DISTINCT p FROM Party p WHERE p.visibility = 'PUBLIC' ORDER BY p.time_start DESC",
                    Party.class)
                    .getResultList();
        }

        return entityManager.createQuery(
                "SELECT DISTINCT p FROM Party p " +
                "LEFT JOIN p.invitations i " +
                "LEFT JOIN p.users pu " +
                "WHERE p.visibility = 'PUBLIC' " +
                "OR p.host_user.id = :userId " +
                "OR i.recipient.id = :userId " +
                "OR pu.id = :userId " +
                "ORDER BY p.time_start DESC",
                Party.class)
                .setParameter("userId", userId)
                .getResultList();
    }

    public Response addParty(PartyCreateDto partyCreateDto, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        User host = entityManager.find(User.class, userId);
        if (host == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "User not found"))
                    .build();
        }

        validatePrivateInvitees(partyCreateDto, userId);
        Party party = partyCreateDtoToParty(partyCreateDto);
        party.setHost_user(host);

        String visibility = normalizeVisibility(partyCreateDto.visibility());
        party.setVisibility(visibility);

        entityManager.persist(party);

        inviteSelectedUsersForPrivateParty(partyCreateDto, party, host, userId);

        return Response.created(
                UriBuilder.fromResource(PartyResource.class)
                        .path(String.valueOf(party.getId()))
                        .build()
        ).build();
    }

    public Response removeParty(Long id, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = entityManager.find(Party.class, id);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }
        if (party.getHost_user() == null || !Objects.equals(party.getHost_user().getId(), userId)) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(at.htl.validation.ApiError.legacy("host_only", "Only the party host can delete this party"))
                    .build();
        }
        notifyCancellationRecipients(party);
        deleteParty(party);
        return Response.noContent().build();
    }

    /**
     * Removes a party on behalf of PartyHub (admin cancellation or a suspended host) the same way a host's deletion
     * does, but notifies with a system notification from PartyHub instead of the host. Joined guests and pending
     * invitees are notified once each; the host never through this path. Returns the number notified.
     * Must run inside a transaction.
     */
    public int removeAsPartyHub(Party party, at.htl.notification.SystemNotificationType type, String guestMessage,
                                String messageKey, Map<String, String> messageParams) {
        Set<User> recipients = cancellationRecipients(party);
        recipients.forEach(recipient -> notificationRepository.createSystemNotification(recipient, type, guestMessage,
                messageKey, messageParams));
        deleteParty(party);
        return recipients.size();
    }

    /** Joined guests and pending invitees of the party, without the host. */
    public Set<User> cancellationRecipients(Party party) {
        Map<Long, User> recipients = new LinkedHashMap<>();
        if (party.getInvitations() != null) {
            party.getInvitations().stream()
                    .filter(invitation -> "PENDING".equalsIgnoreCase(invitation.getStatus()))
                    .map(Invitation::getRecipient)
                    .filter(Objects::nonNull)
                    .forEach(user -> recipients.putIfAbsent(user.getId(), user));
        }
        if (party.getUsers() != null) {
            party.getUsers().forEach(user -> recipients.putIfAbsent(user.getId(), user));
        }
        if (party.getHost_user() != null) {
            recipients.remove(party.getHost_user().getId());
        }
        return new java.util.LinkedHashSet<>(recipients.values());
    }

    private void deleteParty(Party party) {
        List<Notification> notifications = entityManager.createQuery(
                        "SELECT n FROM Notification n WHERE n.party.id = :partyId",
                        Notification.class)
                .setParameter("partyId", party.getId())
                .getResultList();
        notifications.forEach(entityManager::remove);
        party.getMedia().forEach(imageFiles::removeMediaAfterCommit);
        entityManager.createQuery("delete from PartyCoverPhoto where partyId = :partyId")
                .setParameter("partyId", party.getId()).executeUpdate();
        Long locationId = party.getLocation().getId();
        entityManager.remove(party);
        locationRepository.removeUnused(List.of(locationId));
        bringAlongChanged.fire(new BringAlongChanged(party.getId()));
    }

    public Response updateParty(Long id, PartyCreateDto partyCreateDto, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = entityManager.find(Party.class, id);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        if (party.getHost_user() == null || !party.getHost_user().getId().equals(userId)) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }

        User host = entityManager.find(User.class, userId);
        if (host == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "User not found"))
                    .build();
        }

        validatePrivateInvitees(partyCreateDto, userId);
        String oldSignature = partyUpdateSignature(party);
        Long previousLocation = party.getLocation().getId();

        party.setTitle(partyCreateDto.title());
        party.setDescription(partyCreateDto.description());
        if (partyCreateDto.contentLanguage() != null) party.setContentLanguage(partyCreateDto.contentLanguage());
        party.setFee(partyCreateDto.fee());
        // Clients without currency support (the iOS app) keep the stored currency.
        if (partyCreateDto.feeCurrency() != null) {
            party.setFeeCurrency(partyCreateDto.feeCurrency());
        }
        party.setTime_start(partyCreateDto.time_start());
        party.setTime_end(partyCreateDto.time_end());
        party.setWebsite(partyCreateDto.website());
        party.setMax_age(partyCreateDto.max_age());
        party.setMin_age(partyCreateDto.min_age());
        party.setMax_people(partyCreateDto.max_people());
        String visibility = normalizeVisibility(partyCreateDto.visibility());
        party.setVisibility(visibility);
        party.setHost_user(host);

        party.setLocation(resolveLocation(party.getLocation(), partyCreateDto));

        if (!previousLocation.equals(party.getLocation().getId())) {
            locationRepository.removeUnused(List.of(previousLocation));
        }
        party.setTheme(partyCreateDto.theme());
        Set<Long> newlyInvitedUserIds = inviteSelectedUsersForPrivateParty(partyCreateDto, party, host, userId);

        if (!Objects.equals(oldSignature, partyUpdateSignature(party))) {
            notifyPartyUpdated(party, host, userId, newlyInvitedUserIds);
        }

        return Response.ok(party).build();
    }

    private void validatePrivateInvitees(PartyCreateDto input, Long hostId) {
        if (!"PRIVATE".equalsIgnoreCase(input.visibility()) || input.selectedUsers() == null) return;
        for (String selected : input.selectedUsers()) {
            User recipient = findSelectedUser(selected);
            if (recipient == null || recipient.getId().equals(hostId)
                    || !followRepository.isFollowing(hostId, recipient.getId())
                    || !followRepository.isFollowing(recipient.getId(), hostId)) {
                throw new jakarta.ws.rs.BadRequestException("Invalid private invitee");
            }
        }
    }

    private Set<Long> inviteSelectedUsersForPrivateParty(
            PartyCreateDto partyCreateDto,
            Party party,
            User host,
            Long hostUserId) {
        Set<Long> notifiedRecipientIds = new HashSet<>();
        if (!"PRIVATE".equalsIgnoreCase(party.getVisibility()) ||
                partyCreateDto.selectedUsers() == null ||
                partyCreateDto.selectedUsers().isEmpty()) {
            return notifiedRecipientIds;
        }

        for (String selectedUser : partyCreateDto.selectedUsers()) {
            User recipient = findSelectedUser(selectedUser);

            if (recipient == null || recipient.getId().equals(hostUserId)) {
                continue;
            }

            Optional<Invitation> existingInvitation = findInvitationForRecipient(party, recipient);
            if (existingInvitation.isPresent()) {
                Invitation invitation = existingInvitation.get();
                if (!shouldSendRenewedInvitation(invitation, party, recipient)) {
                    continue;
                }

                invitation.setStatus(INVITATION_PENDING);
                entityManager.merge(invitation);
                sendInvitationNotification(recipient, host, party);
                notifiedRecipientIds.add(recipient.getId());
                continue;
            }

            Invitation invitation = new Invitation();
            invitation.setSender(host);
            invitation.setRecipient(recipient);
            invitation.setParty(party);
            invitation.setStatus(INVITATION_PENDING);
            entityManager.persist(invitation);

            if (party.getInvitations() != null) {
                party.getInvitations().add(invitation);
            }

            sendInvitationNotification(recipient, host, party);
            notifiedRecipientIds.add(recipient.getId());
        }

        return notifiedRecipientIds;
    }

    private boolean hasInvitationForRecipient(Party party, User recipient) {
        return findInvitationForRecipient(party, recipient).isPresent();
    }

    private Optional<Invitation> findInvitationForRecipient(Party party, User recipient) {
        if (party == null || recipient == null || recipient.getId() == null) {
            return Optional.empty();
        }

        if (party.getInvitations() != null &&
                party.getInvitations().stream()
                        .anyMatch(i -> i.getRecipient() != null && i.getRecipient().getId().equals(recipient.getId()))) {
            return party.getInvitations().stream()
                    .filter(i -> i.getRecipient() != null && i.getRecipient().getId().equals(recipient.getId()))
                    .findFirst();
        }

        if (party.getId() == null) {
            return Optional.empty();
        }

        return entityManager.createQuery(
                        "SELECT i FROM Invitation i WHERE i.party.id = :partyId AND i.recipient.id = :recipientId",
                        Invitation.class)
                .setParameter("partyId", party.getId())
                .setParameter("recipientId", recipient.getId())
                .getResultStream()
                .findFirst();
    }

    private boolean shouldSendRenewedInvitation(Invitation invitation, Party party, User recipient) {
        String status = invitation.getStatus();
        boolean attending = party.getUsers() != null &&
                party.getUsers().stream()
                        .anyMatch(user -> user.getId() != null && user.getId().equals(recipient.getId()));

        return INVITATION_DECLINED.equalsIgnoreCase(status) ||
                (INVITATION_ACCEPTED.equalsIgnoreCase(status) && !attending);
    }

    private void sendInvitationNotification(User recipient, User host, Party party) {
        notificationRepository.deleteInvitationNotifications(
                party.getId(),
                host.getId(),
                recipient.getId()
        );
        String hostName = displayName(host);
        String message = hostName + " invited you to the party \"" + party.getTitle() + "\"";
        Notification notification = new Notification(recipient, host, party, message)
                .keyed("notifications.invitation.received", Notification.params("actor", hostName, "party", party.getTitle()));
        notificationRepository.createNotification(notification, NotificationCategory.PARTY_INVITES);
    }

    private void notifyCancellationRecipients(Party party) {
        User host = party.getHost_user();
        if (host == null) {
            return;
        }

        Set<Long> notifiedUserIds = new HashSet<>();

        if ("PRIVATE".equalsIgnoreCase(party.getVisibility())) {
            if (party.getInvitations() != null) {
                for (Invitation invitation : party.getInvitations()) {
                    notifyCancellationRecipient(party, host, invitation.getRecipient(), notifiedUserIds);
                }
            }
        }

        if (party.getUsers() != null) {
            for (User attendee : party.getUsers()) {
                notifyCancellationRecipient(party, host, attendee, notifiedUserIds);
            }
        }
    }

    private void notifyCancellationRecipient(
            Party party,
            User host,
            User recipient,
            Set<Long> notifiedUserIds) {
        if (recipient == null || recipient.getId() == null) {
            return;
        }

        if (host.getId() != null && host.getId().equals(recipient.getId())) {
            return;
        }

        if (!notifiedUserIds.add(recipient.getId())) {
            return;
        }

        String message = "The party \"" + party.getTitle() + "\" was canceled.";
        Notification notification = new Notification(recipient, host, null, message)
                .keyed("notifications.party.canceled", Notification.params("party", party.getTitle()));
        notificationRepository.createNotification(notification, NotificationCategory.PARTY_CANCELLATIONS);
    }

    private void notifyPartyUpdated(Party party, User sender, Long actorUserId, Set<Long> skippedUserIds) {
        String message = "\"" + party.getTitle() + "\" was updated. Check the new details in PartyHub.";
        for (User recipient : collectPartyRecipients(party).values()) {
            if (recipient.getId() != null &&
                    !recipient.getId().equals(actorUserId) &&
                    (skippedUserIds == null || !skippedUserIds.contains(recipient.getId()))) {
                notificationRepository.createNotification(new Notification(recipient, sender, party, message)
                                .keyed("notifications.party.updated", Notification.params("party", party.getTitle())),
                        NotificationCategory.PARTY_UPDATES);
            }
        }
    }

    private void notifyPartyDeleted(Party party) {
        for (User recipient : collectPartyRecipients(party).values()) {
            outOfAppNotificationService.sendLocalized(recipient, "mail.partyDeleted.subject", "mail.partyDeleted.body",
                    Map.of("party", party.getTitle()), NotificationCategory.PARTY_CANCELLATIONS);
        }
    }

    private Map<Long, User> collectPartyRecipients(Party party) {
        Map<Long, User> recipients = new LinkedHashMap<>();

        if (party.getUsers() != null) {
            for (User attendee : party.getUsers()) {
                addRecipient(recipients, attendee);
            }
        }

        if (party.getInvitations() != null) {
            for (Invitation invitation : party.getInvitations()) {
                addRecipient(recipients, invitation.getRecipient());
            }
        }

        return recipients;
    }

    private void addRecipient(Map<Long, User> recipients, User user) {
        if (user != null && user.getId() != null) {
            recipients.putIfAbsent(user.getId(), user);
        }
    }

    private String partyUpdateSignature(Party party) {
        return Objects.toString(party.getTitle(), "") + "|" +
                Objects.toString(party.getDescription(), "") + "|" +
                Objects.toString(party.getFee(), "") + "|" + party.getFeeCurrency() + "|" +
                Objects.toString(party.getTime_start(), "") + "|" +
                Objects.toString(party.getTime_end(), "") + "|" +
                Objects.toString(party.getWebsite(), "") + "|" +
                Objects.toString(party.getMax_age(), "") + "|" +
                Objects.toString(party.getMin_age(), "") + "|" +
                Objects.toString(party.getMax_people(), "") + "|" +
                Objects.toString(party.getVisibility(), "") + "|" +
                Objects.toString(party.getTheme(), "") + "|" +
                (party.getLocation() != null ? Objects.toString(party.getLocation().getAddress(), "") : "") + "|" +
                (party.getLocation() != null ? Objects.toString(party.getLocation().getLatitude(), "") : "") + "|" +
                (party.getLocation() != null ? Objects.toString(party.getLocation().getLongitude(), "") : "");
    }

    public List<Party> findByTitleOrDescription(String q) {
        String like = "%" + q.trim().toLowerCase() + "%";
        String jpql = "SELECT p FROM Party p WHERE LOWER(p.title) LIKE :like OR LOWER(p.description) LIKE :like";
        return entityManager.createQuery(jpql, Party.class)
                .setParameter("like", like)
                .getResultList();
    }

    public List<Party> findByTheme(String theme) {
        String like = "%" + theme.trim().toLowerCase() + "%";
        String jpql = "SELECT p FROM Party p WHERE LOWER(p.theme) LIKE :theme";
        return entityManager.createQuery(jpql, Party.class)
                .setParameter("theme", like)
                .getResultList();
    }

    public List<Party> findByDateRange(String dateFrom, String dateTo) {
        if (dateFrom == null || dateTo == null) {
            throw new BadRequestException("date_from and date_to are required");
        }
        LocalDateTime start = parseDateTime(dateFrom);
        LocalDateTime end = parseDateTime(dateTo);

        String jpql = "SELECT p FROM Party p WHERE p.time_start BETWEEN :start AND :end";
        return entityManager.createQuery(jpql, Party.class)
                .setParameter("start", start)
                .setParameter("end", end)
                .getResultList();
    }

    public Response sortParty(String sort) {
        String query = sort.equalsIgnoreCase("asc") ?
                "SELECT p FROM Party p ORDER BY p.time_start ASC" :
                "SELECT p FROM Party p ORDER BY p.time_start DESC";
        return Response.ok(entityManager.createQuery(query, Party.class).getResultList()).build();
    }

    public Party getPartyById(Long party_id) {
        return entityManager.find(Party.class, party_id);
    }

    public Party getPartyByIdIfVisible(Long party_id, Long userId) {
        Party party = entityManager.find(Party.class, party_id);
        if (party == null) {
            return null;
        }
        // While the host is suspended the party answers like a missing one, without revealing why.
        if (party.getHost_user() != null && suspensions.isSuspended(party.getHost_user().getId())) {
            return null;
        }

        if ("PUBLIC".equalsIgnoreCase(party.getVisibility())) {
            return party;
        }

        if (userId != null) {
            if (party.getHost_user() != null && party.getHost_user().getId().equals(userId)) {
                return party;
            }

            boolean hasInvitation = party.getInvitations() != null &&
                    party.getInvitations().stream().anyMatch(i -> "PENDING".equals(i.getStatus()) && i.getRecipient().getId().equals(userId));
            if (hasInvitation) {
                return party;
            }

            if (party.getUsers() != null && party.getUsers().stream().anyMatch(u -> u.getId().equals(userId))) {
                return party;
            }
        }

        return null;
    }

    public Response getInvitedMembers(Long partyId, Long userId) {
        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        Set<Long> attendeeIds = new HashSet<>();
        if (party.getUsers() != null) {
            for (User attendee : party.getUsers()) {
                if (attendee.getId() != null) {
                    attendeeIds.add(attendee.getId());
                }
            }
        }

        List<Invitation> invitations = entityManager.createQuery(
                        "SELECT i FROM Invitation i " +
                                "LEFT JOIN FETCH i.recipient " +
                                "WHERE i.party.id = :partyId " +
                                "ORDER BY i.recipient.displayName, i.recipient.distinctName",
                        Invitation.class)
                .setParameter("partyId", partyId)
                .getResultList();

        List<InvitedMemberDto> invitedMembers = invitations.stream()
                .filter(invitation -> invitation.getRecipient() != null)
                .map(invitation -> {
                    User recipient = invitation.getRecipient();
                    String status = invitationStatusForDisplay(invitation, attendeeIds);
                    return new InvitedMemberDto(
                            recipient.getId(),
                            recipient.getUsername(),
                            recipient.getDisplayName(),
                            recipient.getDistinctName(),
                            status
                    );
                })
                .toList();

        return Response.ok(invitedMembers).build();
    }

    public Response getJoinedMembers(Long partyId, Long userId) {
        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        List<User> attendees = entityManager.createQuery(
                        "SELECT u FROM Party p JOIN p.users u " +
                                "WHERE p.id = :partyId " +
                                "ORDER BY u.displayName, u.username, u.distinctName",
                        User.class)
                .setParameter("partyId", partyId)
                .getResultList();

        // Suspended guests stay joined but are not shown to others until their suspension ends.
        Set<Long> suspended = suspensions.suspendedUserIds();
        List<InvitedMemberDto> joinedMembers = attendees.stream()
                .filter(user -> !suspended.contains(user.getId()))
                .map(user -> new InvitedMemberDto(
                        user.getId(),
                        user.getUsername(),
                        user.getDisplayName(),
                        user.getDistinctName(),
                        "JOINED"
                ))
                .toList();

        return Response.ok(joinedMembers).build();
    }

    private String invitationStatusForDisplay(Invitation invitation, Set<Long> attendeeIds) {
        User recipient = invitation.getRecipient();
        String status = invitation.getStatus();

        if ("DECLINED".equalsIgnoreCase(status)) {
            return "DECLINED";
        }

        if ("ACCEPTED".equalsIgnoreCase(status) ||
                (recipient != null && recipient.getId() != null && attendeeIds.contains(recipient.getId()))) {
            return "ACCEPTED";
        }

        return "PENDING";
    }

    public Response attendParty(Long partyId, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("party_not_found", "Party not found"))
                    .build();
        }

        if (party.getHost_user() != null && Objects.equals(party.getHost_user().getId(), userId)) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(at.htl.validation.ApiError.legacy("host_cannot_join", "Hosts cannot join their own party"))
                    .build();
        }
        if (isBlockedWithHost(party, userId)) {
            // Answer like a missing party so the block stays silent.
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("party_not_found", "Party not found"))
                    .build();
        }

        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "User not found"))
                    .build();
        }

        Set<User> attendees = ensureUsers(party);

        if (!attendees.contains(user)) {
            Optional<Invitation> invitation = findInvitationForRecipient(party, user);
            attendees.add(user);
            historyRecorder.recordAttendance(party, user, AttendanceEventType.JOINED);
            if (invitation.isPresent()) {
                invitation.get().setStatus(INVITATION_ACCEPTED);
                entityManager.merge(invitation.get());
                Long senderId = invitation.get().getSender() != null
                        ? invitation.get().getSender().getId()
                        : null;
                notificationRepository.deleteInvitationNotifications(party.getId(), senderId, user.getId());
                notifyHost(party, user, displayName(user) + " accepted your invitation to the party \"" + party.getTitle() + "\".",
                        "notifications.invitation.accepted",
                        Notification.params("actor", displayName(user), "party", party.getTitle()));
            }
        }

        return Response.noContent().build();
    }

    public Response leaveParty(Long partyId, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("party_not_found", "Party not found"))
                    .build();
        }

        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "User not found"))
                    .build();
        }

        Set<User> attendees = ensureUsers(party);

        if (attendees.contains(user)) {
            // A leaving guest no longer brings anything; free their pledges for others.
            bringAlongService.removePledgesOf(party.getId(), user.getId());
            attendees.remove(user);
            historyRecorder.recordAttendance(party, user, AttendanceEventType.LEFT);
            Optional<Invitation> invitation = findInvitationForRecipient(party, user);
            if (invitation.isPresent()) {
                invitation.get().setStatus(INVITATION_DECLINED);
                entityManager.merge(invitation.get());
            }
            notifyHost(party, user, displayName(user) + " left the party \"" + party.getTitle() + "\".",
                    "notifications.party.guestLeft", Notification.params("actor", displayName(user), "party", party.getTitle()));
            entityManager.merge(party);
            return Response.ok(party).build();
        }
        return Response.status(Response.Status.NOT_FOUND).build();
    }

    public Response attendStatus(Long partyId, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("party_not_found", "Party not found"))
                    .build();
        }

        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "User not found"))
                    .build();
        }

        Set<User> attendees = ensureUsers(party);
        boolean attending = attendees.contains(user);
        int count = attendees.size();

        return Response.ok(Map.of("attending", attending, "count", count)).build();
    }

    public InvitationStatsDto getInvitationStats(Long partyId, Long userId) {
        Party party = getPartyByIdIfVisible(partyId, userId);
        if (party == null) {
            return null;
        }

        List<Invitation> invitations = entityManager.createQuery(
                        "SELECT i FROM Invitation i WHERE i.party.id = :partyId",
                        Invitation.class)
                .setParameter("partyId", partyId)
                .getResultList();

        long accepted = 0;
        long declined = 0;
        long pending = 0;

        for (Invitation inv : invitations) {
            switch (inv.getStatus().toUpperCase()) {
                case "ACCEPTED" -> accepted++;
                case "DECLINED" -> declined++;
                default -> pending++;
            }
        }

        if (party.getHost_user() != null) {
            accepted++;
        }

        long totalInvited = accepted + declined + pending;
        double acceptedRatio = totalInvited > 0 ? (double) accepted / totalInvited : 0.0;

        return new InvitationStatsDto(totalInvited, accepted, declined, pending, acceptedRatio);
    }

    private LocalDateTime parseDateTime(String dateStr) {
        if (dateStr == null || dateStr.isBlank()) return null;
        try {
            if (dateStr.contains("T")) {
                return LocalDateTime.parse(dateStr.trim().replace(" ", "T"));
            }
            return LocalDateTime.parse(dateStr.trim(), PARTY_DTF);
        } catch (DateTimeParseException e) {
            throw new BadRequestException("Ungültiges Datumsformat: " + dateStr + ". Erwartet: yyyy-MM-ddTHH:mm:ss oder dd.MM.yyyy HH:mm");
        }
    }

    private Party partyCreateDtoToParty(PartyCreateDto dto) {
        Party party = new Party();
        party.setTitle(dto.title());
        party.setDescription(dto.description());
        if (dto.contentLanguage() != null) party.setContentLanguage(dto.contentLanguage());
        party.setFee(dto.fee());
        party.setFeeCurrency(dto.feeCurrency() == null ? "EUR" : dto.feeCurrency());
        party.setTime_start(dto.time_start());
        party.setTime_end(dto.time_end());
        party.setWebsite(dto.website());
        party.setMax_people(dto.max_people());
        party.setMax_age(dto.max_age());
        party.setMin_age(dto.min_age());

        party.setLocation(resolveLocation(null, dto));

        party.setTheme(dto.theme());
        party.setVisibility(normalizeVisibility(dto.visibility()));

        party.setCreated_at(LocalDateTime.now());
        return party;
    }

    /**
     * The location for the submitted coordinates and address. The party's current row is kept when both are
     * unchanged; otherwise it gets a new row. Existing rows are never modified, because older parties at the same
     * place may share one, and a changed address must not be dropped or rewrite another party's address.
     */
    private Location resolveLocation(Location current, PartyCreateDto dto) {
        if (current != null
                && Objects.equals(current.getLatitude(), dto.latitude())
                && Objects.equals(current.getLongitude(), dto.longitude())
                && Objects.equals(current.getAddress(), dto.location_address())) {
            return current;
        }
        Location location = new Location();
        location.setLatitude(dto.latitude());
        location.setLongitude(dto.longitude());
        location.setAddress(dto.location_address());
        entityManager.persist(location);
        return location;
    }

    private String normalizeVisibility(String visibility) {
        if (visibility == null || visibility.isBlank()) {
            return "PUBLIC";
        }

        return visibility.trim().equalsIgnoreCase("private") ? "PRIVATE" : "PUBLIC";
    }

    private User findSelectedUser(String selectedUser) {
        if (selectedUser == null || selectedUser.isBlank()) {
            return null;
        }

        String value = selectedUser.trim();

        try {
            return entityManager.find(User.class, Long.parseLong(value));
        } catch (NumberFormatException ignored) {
            return entityManager.createQuery(
                    "SELECT u FROM User u WHERE u.distinctName = :distinctName",
                    User.class)
                    .setParameter("distinctName", value)
                    .getResultStream()
                    .findFirst()
                    .orElse(null);
        }
    }

    /** Whether the user and the party's host block each other in either direction. */
    public boolean isBlockedWithHost(Party party, Long userId) {
        return party.getHost_user() != null && userId != null
                && blockRepository.isBlockedEitherWay(userId, party.getHost_user().getId());
    }

    private Set<User> ensureUsers(Party party) {
        if (party.getUsers() == null) {
            party.setUsers(new HashSet<>());
        }

        return party.getUsers();
    }

    public void notifyHostOfBringAlongChange(Party party, User guest, String item, String unit, int quantity) {
        if (party.getHost_user() == null || party.getHost_user().getId().equals(guest.getId())) {
            return;
        }
        String name = displayName(guest);
        if (name.codePointCount(0, name.length()) > 80) {
            name = name.substring(0, name.offsetByCodePoints(0, 79)) + "…";
        }
        String amount = unit == null ? Integer.toString(quantity) : quantity + " " + unit;
        String message = quantity == 0
                ? name + " will no longer bring " + item + "."
                : name + " will bring " + amount + " of " + item + ".";
        String key = quantity == 0 ? "notifications.bringAlong.withdrawn"
                : unit == null ? "notifications.bringAlong.pledged" : "notifications.bringAlong.pledgedWithUnit";
        notifyHost(party, guest, message, key, Notification.params("actor", name, "item", item,
                "count", quantity == 0 ? null : Integer.toString(quantity), "unit", quantity == 0 ? null : unit));
    }

    private void notifyHost(Party party, User actor, String message, String key, Map<String, String> params) {
        User host = party.getHost_user();
        if (host == null || actor == null) {
            return;
        }

        if (host.getId() != null && host.getId().equals(actor.getId())) {
            return;
        }

        Notification notification = new Notification(host, actor, party, message).keyed(key, params);
        notificationRepository.createNotification(notification, NotificationCategory.INVITATION_RESPONSES);
    }

    private String displayName(User user) {
        if (user == null) {
            return "Someone";
        }
        if (user.getDisplayName() != null && !user.getDisplayName().isBlank()) {
            return user.getDisplayName();
        }
        if (user.getUsername() != null && !user.getUsername().isBlank()) {
            return user.getUsername();
        }
        if (user.getDistinctName() != null && !user.getDistinctName().isBlank()) {
            return user.getDistinctName();
        }
        return "Someone";
    }

    /** Parties hosted by {@code hostId} that {@code viewerId} may see, newest first. */
    public List<Party> hostedPartiesVisibleTo(Long hostId, Long viewerId) {
        return entityManager.createQuery(
                        "SELECT DISTINCT p FROM Party p LEFT JOIN p.invitations i LEFT JOIN p.users pu " +
                                "WHERE p.host_user.id = :hostId AND (p.visibility = :publicVisibility " +
                                "OR p.host_user.id = :viewerId OR i.recipient.id = :viewerId OR pu.id = :viewerId) " +
                                "AND " + at.htl.moderation.SuspensionRepository.HOST_NOT_SUSPENDED + " " +
                                "ORDER BY p.time_start DESC, p.id ASC", Party.class)
                .setParameter("suspensionNow", LocalDateTime.now())
                .setParameter("hostId", hostId)
                .setParameter("viewerId", viewerId != null ? viewerId : -1L)
                .setParameter("publicVisibility", "PUBLIC")
                .getResultList();
    }

    public List<Party> findWithFilters(FilterParams filters, Long userId) {
        return findVisibleParties(filters, userId, null, null, null, false);
    }

    public List<Party> findVisibleParties(FilterParams filters, Long userId, String dateFrom, String dateTo,
                                          String sort, boolean includePast) {
        return queryVisibleParties(filters, userId, dateFrom, dateTo, sort, includePast, false);
    }

    List<Party> recommendationCandidates(FilterParams filters, Long viewerId, String dateFrom, String dateTo) {
        return queryVisibleParties(filters, viewerId, dateFrom, dateTo, "asc", false, true);
    }

    private static final int RECOMMENDATION_WINDOW = 500;
    private static final String VISIBLE_HOST = """
            AND NOT EXISTS (SELECT b FROM UserBlock b WHERE (b.blockerId = :userId AND b.blockedId = p.host_user.id)
                OR (b.blockedId = :userId AND b.blockerId = p.host_user.id))
            """ + " AND " + at.htl.moderation.SuspensionRepository.HOST_NOT_SUSPENDED;

    private static final String NOT_HOSTED_OR_JOINED = """
             AND p.host_user.id <> :userId
             AND NOT EXISTS (SELECT memberUser.id FROM Party joinedParty JOIN joinedParty.users memberUser
                 WHERE joinedParty = p AND memberUser.id = :userId)
            """;

    // Email is restricted to public events even when the recipient holds a private invitation.
    List<Party> emailRecommendationCandidates(Long viewerId, LocalDateTime now, Set<Long> sentPartyIds) {
        String jpql = """
                SELECT p FROM Party p
                WHERE p.visibility = 'PUBLIC' AND p.time_start > :now AND p.time_start <= :until
                AND (p.time_end IS NULL OR p.time_end > :now)
                """ + VISIBLE_HOST + NOT_HOSTED_OR_JOINED
                + (sentPartyIds.isEmpty() ? "" : " AND p.id NOT IN :sentPartyIds")
                + " ORDER BY p.time_start ASC, p.id ASC";
        var query = entityManager.createQuery(jpql, Party.class)
                .setParameter("userId", viewerId)
                .setParameter("now", now)
                .setParameter("until", now.plusDays(14))
                .setParameter("suspensionNow", now);
        if (!sentPartyIds.isEmpty()) query.setParameter("sentPartyIds", sentPartyIds);
        return query.setMaxResults(RECOMMENDATION_WINDOW).getResultList();
    }

    private List<Party> queryVisibleParties(FilterParams filters, Long userId, String dateFrom, String dateTo,
                                             String sort, boolean includePast, boolean recommendations) {
        LocalDateTime now = LocalDateTime.now();
        LocalDateTime from = dateFrom == null || dateFrom.isBlank() ? null
                : dateFrom.trim().length() == 10 ? java.time.LocalDate.parse(dateFrom.trim()).atStartOfDay() : parseDateTime(dateFrom);
        LocalDateTime to = dateTo == null || dateTo.isBlank() ? null
                : dateTo.trim().length() == 10 ? java.time.LocalDate.parse(dateTo.trim()).atTime(java.time.LocalTime.MAX) : parseDateTime(dateTo);
        if (from != null && to != null && from.isAfter(to)) throw new IllegalArgumentException("Invalid date range");

        StringBuilder jpql = new StringBuilder(
            "SELECT DISTINCT p FROM Party p " +
            "LEFT JOIN p.invitations i " +
            "LEFT JOIN p.users pu " +
            "WHERE (p.visibility = 'PUBLIC' " +
            "   OR p.host_user.id = :userId " +
            "   OR (i.recipient.id = :userId AND i.status = 'PENDING') " +
            "   OR pu.id = :userId) " +
            VISIBLE_HOST
        );

        if (recommendations) jpql.append(NOT_HOSTED_OR_JOINED);
        if (!includePast) {
            jpql.append(" AND (p.time_end > :now OR (p.time_end IS NULL AND p.time_start >= :now))");
        }
        if (dateFrom != null && !dateFrom.isBlank()) jpql.append(" AND p.time_start >= :dateFrom");
        if (dateTo != null && !dateTo.isBlank()) jpql.append(" AND p.time_start <= :dateTo");

        if (!filters.contentLanguages().isEmpty()) {
            jpql.append(" AND p.contentLanguage IN :languages");
        }
        if (filters.hasTextSearch()) {
            String searchTerm = "%" + filters.query().trim().toLowerCase() + "%";
            jpql.append(" AND (LOWER(p.title) LIKE :query ")
                .append("    OR LOWER(p.description) LIKE :query ")
                .append("    OR LOWER(p.theme) LIKE :query)");
        }

        if (filters.hasThemeFilter()) {
            String themeTerm = "%" + filters.theme().trim().toLowerCase() + "%";
            jpql.append(" AND LOWER(p.theme) LIKE :theme");
        }

        if (filters.hasAgeFilter()) {
            jpql.append(" AND (p.min_age IS NULL OR p.min_age <= :userAge) ")
                .append("AND (p.max_age IS NULL OR p.max_age >= :userAge)");
        }

        if (filters.hasFeeFilter()) {
            if (filters.isFreeOnly()) {
                jpql.append(" AND (p.fee = 0 OR p.fee IS NULL)");
            } else {
                jpql.append(" AND p.fee > 0");
            }
        }

        if (filters.hasLocationFilter()) {
            jpql.append(" AND 6371 * acos(least(1.0, greatest(-1.0, "
                    + "sin(radians(:latitude)) * sin(radians(p.location.latitude)) "
                    + "+ cos(radians(:latitude)) * cos(radians(p.location.latitude)) "
                    + "* cos(radians(p.location.longitude - :longitude))))) <= :distance");
        }

        jpql.append(" ORDER BY p.time_start " + ("asc".equalsIgnoreCase(sort) ? "ASC" : "DESC") + ", p.id ASC");

        var query = entityManager.createQuery(jpql.toString(), Party.class);
        query.setParameter("userId", userId != null ? userId : -1L);
        query.setParameter("suspensionNow", now);
        if (!includePast) query.setParameter("now", now);
        if (!filters.contentLanguages().isEmpty()) query.setParameter("languages", filters.contentLanguages());
        if (from != null) query.setParameter("dateFrom", from);
        if (to != null) query.setParameter("dateTo", to);

        if (filters.hasTextSearch()) {
            query.setParameter("query", "%" + filters.query().trim().toLowerCase() + "%");
        }

        if (filters.hasThemeFilter()) {
            query.setParameter("theme", "%" + filters.theme().trim().toLowerCase() + "%");
        }

        if (filters.hasAgeFilter()) {
            query.setParameter("userAge", filters.userAge());
        }

        if (filters.hasLocationFilter()) {
            query.setParameter("latitude", filters.userLatitude());
            query.setParameter("longitude", filters.userLongitude());
            query.setParameter("distance", filters.distanceKm());
        }
        // Rank a bounded chronological window before applying the requested page.
        if (recommendations) return query.setMaxResults(RECOMMENDATION_WINDOW).getResultList();
        int limit = filters.limit() != null ? filters.limit() : 50;
        int offset = filters.offset() != null ? filters.offset() : 0;
        return query.setMaxResults(limit).setFirstResult(offset).getResultList();
    }

    private List<Party> filterByDistance(List<Party> parties, double userLat, double userLon, int radiusKm) {
        return parties.stream()
            .filter(p -> p.getLocation() != null && 
                   calculateDistance(userLat, userLon, p.getLocation().getLatitude(), p.getLocation().getLongitude()) <= radiusKm)
            .toList();
    }

    static double calculateDistance(double lat1, double lon1, double lat2, double lon2) {
        final int EARTH_RADIUS_KM = 6371;
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                   Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) *
                   Math.sin(dLon / 2) * Math.sin(dLon / 2);
        a = Math.min(1.0, a);
        double c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return EARTH_RADIUS_KM * c;
    }
}
