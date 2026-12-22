package at.htl.invitation;

import at.htl.notificationsettings.NotificationCategory;

import java.util.List;
import java.util.Optional;

import at.htl.history.AttendanceEventType;
import at.htl.history.HistoryRecorder;
import at.htl.notification.Notification;
import at.htl.notification.NotificationRepository;
import at.htl.party.Party;
import at.htl.party.PartyRepository;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;
import jakarta.ws.rs.core.Response;

@ApplicationScoped
@Transactional
public class InvitationRepository {
    @Inject
    at.htl.follow.FollowRepository followRepository;

    @Inject
    EntityManager entityManager;
    @Inject
    PartyRepository partyRepository;
    @Inject
    NotificationRepository notificationRepository;
    @Inject
    HistoryRecorder historyRecorder;
    @Inject
    at.htl.bringalong.BringAlongService bringAlongService;

    private static final String INVITATION_ACCEPTED = "ACCEPTED";
    private static final String INVITATION_DECLINED = "DECLINED";
    private static final String INVITATION_PENDING = "PENDING";

    public Invitation findById(Long id) {
        return entityManager.find(Invitation.class, id);
    }

    public Response invite(InvitationDto invitationDto, Long senderId) {
        if (senderId == null) {
            return Response.ok().entity(List.of()).build();
        }

        User sender = entityManager.find(User.class, senderId);
        if (sender == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("user_not_found", "Sender user not found"))
                    .build();
        }

        Party party = partyRepository.getPartyById(invitationDto.partyId());
        User recipient = entityManager.find(User.class, invitationDto.recipient());

        if (party == null || recipient == null) {
            return Response.status(Response.Status.NOT_FOUND)
                    .entity(at.htl.validation.ApiError.legacy("invitation_target_not_found", "Party or recipient user not found"))
                    .build();
        }

        if (party.getHost_user() == null || !senderId.equals(party.getHost_user().getId())) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }
        if (senderId.equals(recipient.getId())) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("invitation_self", "Hosts cannot invite themselves"))
                    .build();
        }
        if ("PRIVATE".equalsIgnoreCase(party.getVisibility())
                && (!followRepository.isFollowing(senderId, recipient.getId())
                || !followRepository.isFollowing(recipient.getId(), senderId))) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }

        Invitation existingInvitation = findInvitation(party.getId(), recipient.getId());
        if (existingInvitation != null) {
            if (!"DECLINED".equalsIgnoreCase(existingInvitation.getStatus())) {
                return Response.status(Response.Status.CONFLICT).build();
            }

            existingInvitation.setStatus("PENDING");
            entityManager.merge(existingInvitation);
            sendInvitationNotification(recipient, sender, party);
            return Response.status(Response.Status.CREATED).build();
        }

        Invitation invitation = new Invitation();
        invitation.setParty(party);
        invitation.setRecipient(recipient);
        invitation.setSender(sender);
        invitation.setStatus("PENDING");
        entityManager.persist(invitation);

        if (party.getInvitations() != null) {
            party.getInvitations().add(invitation);
        }

        sendInvitationNotification(recipient, sender, party);

        return Response.status(Response.Status.CREATED).build();
    }

    public List<InvitationListDto> getReceivedInvites(Long userId) {
        if (userId == null) {
            return List.of();
        }
        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return List.of();
        }
        return entityManager.createQuery(
                        "select u from Invitation u " +
                        "left join fetch u.sender " +
                        "left join fetch u.party " +
                        "where u.recipient = :user",
                        Invitation.class)
                .setParameter("user", user)
                .getResultList()
                .stream()
                .map(InvitationListDto::from)
                .toList();
    }

    public List<InvitationListDto> getSentInvites(Long userId) {
        if (userId == null) {
            return List.of();
        }
        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return List.of();
        }
        return entityManager.createQuery(
                        "select u from Invitation u " +
                        "left join fetch u.sender " +
                        "left join fetch u.party " +
                        "where u.sender = :user",
                        Invitation.class)
                .setParameter("user", user)
                .getResultList()
                .stream()
                .map(InvitationListDto::from)
                .toList();
    }

    public Response deleteInvite(Long id, Long userId) {
        if (userId == null) {
            return Response.status(Response.Status.BAD_REQUEST)
                    .entity(at.htl.validation.ApiError.legacy("user_id_required", "User ID required"))
                    .build();
        }

        Invitation invitation = entityManager.find(Invitation.class, id);
        if (invitation == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        Long senderId = invitation.getSender() != null ? invitation.getSender().getId() : null;
        Long recipientId = invitation.getRecipient() != null ? invitation.getRecipient().getId() : null;
        Long partyId = invitation.getParty() != null ? invitation.getParty().getId() : null;
        boolean isSender = senderId != null && senderId.equals(userId);
        boolean isRecipient = recipientId != null && recipientId.equals(userId);

        if (!isSender && !isRecipient) {
            return Response.status(Response.Status.FORBIDDEN)
                    .entity(at.htl.validation.ApiError.legacy("invitation_delete_forbidden", "Not authorized to delete this invitation"))
                    .build();
        }

        notificationRepository.deleteInvitationNotifications(partyId, senderId, recipientId);

        if (isRecipient) {
            invitation.setStatus("DECLINED");
            entityManager.merge(invitation);
            removeAttendee(partyId, userId);
            return Response.noContent().build();
        }

        Party party = invitation.getParty();
        if (party != null && party.getInvitations() != null) {
            party.getInvitations().remove(invitation);
        }

        entityManager.remove(invitation);
        return Response.noContent().build();
    }

    public Response getInvitationDetails(Long invitationId, Long userId) {
        Invitation invitation = entityManager.find(Invitation.class, invitationId);
        if (invitation == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        Long senderId = invitation.getSender() != null ? invitation.getSender().getId() : null;
        Long recipientId = invitation.getRecipient() != null ? invitation.getRecipient().getId() : null;
        boolean isSender = senderId != null && senderId.equals(userId);
        boolean isRecipient = recipientId != null && recipientId.equals(userId);

        if (!isSender && !isRecipient) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }

        Party party = invitation.getParty();
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        User host = party.getHost_user();
        return Response.ok(InvitationDetailsDto.from(invitation, party, host)).build();
    }

    public Response acceptInvite(Long invitationId, Long userId) {
        Invitation invitation = entityManager.find(Invitation.class, invitationId);
        if (invitation == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        Long recipientId = invitation.getRecipient() != null ? invitation.getRecipient().getId() : null;
        if (recipientId == null || !recipientId.equals(userId)) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }

        if (INVITATION_ACCEPTED.equalsIgnoreCase(invitation.getStatus())) {
            return Response.noContent().build();
        }
        // Only a pending invitation can be accepted; a declined one needs the host to renew it.
        if (!INVITATION_PENDING.equalsIgnoreCase(invitation.getStatus())) {
            return Response.status(Response.Status.CONFLICT)
                    .entity(at.htl.validation.ApiError.legacy("invitation_not_pending", "This invitation is no longer open"))
                    .build();
        }

        Party party = invitation.getParty();
        if (party == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        if (partyRepository.isBlockedWithHost(party, userId)) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        User user = entityManager.find(User.class, userId);
        if (user == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        invitation.setStatus(INVITATION_ACCEPTED);
        entityManager.merge(invitation);

        if (party.getUsers() != null && party.getUsers().add(user)) {
            historyRecorder.recordAttendance(party, user, AttendanceEventType.JOINED);
        }

        Long senderId = invitation.getSender() != null ? invitation.getSender().getId() : null;
        notificationRepository.deleteInvitationNotifications(party.getId(), senderId, userId);

        if (invitation.getSender() != null) {
            String displayName = user.getDisplayName() != null ? user.getDisplayName() : user.getUsername();
            String message = displayName + " accepted your invitation to the party \"" + party.getTitle() + "\"";
            notificationRepository.createNotification(
                new Notification(invitation.getSender(), user, party, message)
                        .keyed("notifications.invitation.accepted", Notification.params("actor", displayName, "party", party.getTitle())),
                NotificationCategory.INVITATION_RESPONSES);
        }

        return Response.ok().build();
    }

    public Response declineInvite(Long invitationId, Long userId) {
        Invitation invitation = entityManager.find(Invitation.class, invitationId);
        if (invitation == null) {
            return Response.status(Response.Status.NOT_FOUND).build();
        }

        Long recipientId = invitation.getRecipient() != null ? invitation.getRecipient().getId() : null;
        if (recipientId == null || !recipientId.equals(userId)) {
            return Response.status(Response.Status.FORBIDDEN).build();
        }

        if (INVITATION_DECLINED.equalsIgnoreCase(invitation.getStatus())) {
            return Response.noContent().build();
        }

        Party party = invitation.getParty();
        invitation.setStatus(INVITATION_DECLINED);
        entityManager.merge(invitation);
        if (party != null) {
            removeAttendee(party, userId);
        }

        Long senderId = invitation.getSender() != null ? invitation.getSender().getId() : null;
        notificationRepository.deleteInvitationNotifications(
            party != null ? party.getId() : null, senderId, userId);

        if (invitation.getSender() != null && party != null) {
            User user = entityManager.find(User.class, userId);
            String displayName = user != null && user.getDisplayName() != null ? user.getDisplayName() : String.valueOf(userId);
            String message = displayName + " declined your invitation to the party \"" + party.getTitle() + "\"";
            notificationRepository.createNotification(
                new Notification(invitation.getSender(), user, party, message)
                        .keyed("notifications.invitation.declined", Notification.params("actor", displayName, "party", party.getTitle())),
                NotificationCategory.INVITATION_RESPONSES);
        }

        return Response.ok().build();
    }

    private void removeAttendee(Long partyId, Long userId) {
        if (partyId == null) {
            return;
        }

        Party party = entityManager.find(Party.class, partyId);
        if (party != null) {
            removeAttendee(party, userId);
        }
    }

    private void removeAttendee(Party party, Long userId) {
        if (party == null || party.getUsers() == null || userId == null) {
            return;
        }

        boolean removed = party.getUsers().removeIf(user ->
                user != null && user.getId() != null && user.getId().equals(userId));

        if (removed) {
            // Like leaving the party: a guest who is no longer coming frees their bring-along pledges.
            bringAlongService.removePledgesOf(party.getId(), userId);
            historyRecorder.recordAttendance(party, entityManager.getReference(User.class, userId), AttendanceEventType.LEFT);
            entityManager.merge(party);
        }
    }

    private Invitation findInvitation(Long partyId, Long recipientId) {
        List<Invitation> result = entityManager.createQuery(
                        "select i from Invitation i where i.party.id = :partyId and i.recipient.id = :recipientId",
                        Invitation.class)
                .setParameter("partyId", partyId)
                .setParameter("recipientId", recipientId)
                .setMaxResults(1)
                .getResultList();
        return result.isEmpty() ? null : result.get(0);
    }

    private void sendInvitationNotification(User recipient, User sender, Party party) {
        notificationRepository.deleteInvitationNotifications(
                party.getId(),
                sender.getId(),
                recipient.getId()
        );
        String hostName = sender.getDisplayName() != null ? sender.getDisplayName() : sender.getUsername();
        String message = hostName + " invited you to the party \"" + party.getTitle() + "\"";
        notificationRepository.createNotification(new Notification(recipient, sender, party, message)
                        .keyed("notifications.invitation.received", Notification.params("actor", hostName, "party", party.getTitle())),
                NotificationCategory.PARTY_INVITES);
    }
}
