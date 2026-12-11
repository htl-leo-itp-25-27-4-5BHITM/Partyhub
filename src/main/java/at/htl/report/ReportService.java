package at.htl.report;

import at.htl.media.Media;
import at.htl.media.MediaRepository;
import at.htl.party.Party;
import at.htl.party.PartyRepository;
import at.htl.user.User;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Objects;

/** Creates users' reports. Reporters stay anonymous: nothing here is visible to the reported person. */
@ApplicationScoped
public class ReportService {

    static final int DAILY_LIMIT = 20;
    static final Duration LIMIT_WINDOW = Duration.ofHours(24);

    public enum Outcome { CREATED, ALREADY_REPORTED, NOT_FOUND, OWN_CONTENT, TOO_MANY }

    record Target(String label, String context, Long ownerId) {}

    @Inject
    EntityManager em;

    @Inject
    PartyRepository partyRepository;

    @Inject
    MediaRepository mediaRepository;

    /** Must run inside a transaction. */
    public Outcome report(User reporter, ReportRequest request, LocalDateTime now) {
        Target target = visibleTarget(request.targetType(), request.targetId(), reporter.getId());
        if (target == null) {
            // Missing and not visible look the same, so reporting cannot reveal private content.
            return Outcome.NOT_FOUND;
        }
        if (Objects.equals(target.ownerId(), reporter.getId())) {
            return Outcome.OWN_CONTENT;
        }

        // Serialises a reporter's concurrent reports, so the duplicate and limit checks below hold.
        em.lock(reporter, LockModeType.PESSIMISTIC_WRITE);

        long pending = em.createQuery("SELECT COUNT(r) FROM ContentReport r WHERE r.reporter.id = :reporter "
                        + "AND r.targetType = :type AND r.targetId = :target AND r.status IN :pending", Long.class)
                .setParameter("reporter", reporter.getId())
                .setParameter("type", request.targetType())
                .setParameter("target", request.targetId())
                .setParameter("pending", java.util.List.of(ReportStatus.OPEN, ReportStatus.IN_REVIEW))
                .getSingleResult();
        if (pending > 0) {
            return Outcome.ALREADY_REPORTED;
        }

        long recent = em.createQuery("SELECT COUNT(r) FROM ContentReport r WHERE r.reporter.id = :reporter "
                        + "AND r.createdAt > :since", Long.class)
                .setParameter("reporter", reporter.getId())
                .setParameter("since", now.minus(LIMIT_WINDOW))
                .getSingleResult();
        if (recent >= DAILY_LIMIT) {
            return Outcome.TOO_MANY;
        }

        em.persist(new ContentReport(reporter, request.targetType(), request.targetId(), request.category(),
                request.trimmedText(), truncate(target.label()), truncate(target.context()), now));
        return Outcome.CREATED;
    }

    /** The target with its snapshot and owner, or null when it does not exist or the reporter may not see it. */
    Target visibleTarget(ReportTargetType type, long id, Long reporterId) {
        return switch (type) {
            case USER -> {
                User user = em.find(User.class, id);
                yield user == null ? null : new Target(user.getDistinctName(), user.getDisplayName(), user.getId());
            }
            case PARTY -> {
                Party party = partyRepository.getPartyByIdIfVisible(id, reporterId);
                yield party == null ? null : new Target(party.getTitle(), handle(party.getHost_user()), ownerId(party.getHost_user()));
            }
            case MEDIA -> {
                Media media = mediaRepository.findVisibleMedia(id, reporterId).orElse(null);
                yield media == null ? null
                        : new Target(media.getParty().getTitle(), handle(media.getUser()), ownerId(media.getUser()));
            }
        };
    }

    private static String handle(User user) {
        return user == null ? null : user.getDistinctName();
    }

    private static Long ownerId(User user) {
        return user == null ? null : user.getId();
    }

    private static String truncate(String value) {
        if (value == null) {
            return null;
        }
        return value.length() <= 255 ? value : value.substring(0, 255);
    }
}
