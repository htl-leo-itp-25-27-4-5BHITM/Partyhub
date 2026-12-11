package at.htl.moderation;

import at.htl.admin.AdminIdentity;
import at.htl.report.ReportCategory;
import at.htl.report.ReportTargetType;
import jakarta.enterprise.context.ApplicationScoped;
import jakarta.inject.Inject;
import jakarta.persistence.EntityManager;
import jakarta.transaction.Transactional;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Records admin actions. {@link #record} joins the caller's transaction ({@code MANDATORY}), so an action whose audit
 * entry cannot be written is rolled back with it.
 */
@ApplicationScoped
public class AdminAuditLog {

    public record Entry(AdminAction.Type action, ReportTargetType targetType, long targetId, Map<String, Object> snapshot,
                        ReportCategory category, String userMessage, String internalNote, Map<String, Object> affected) {}

    public record Filter(AdminAction.Type action, ReportTargetType targetType, Long targetId, String admin) {}

    public record Page(int page, int size, long total, List<AdminAction> items) {}

    @Inject
    EntityManager em;

    @Inject
    AdminIdentity admin;

    @Transactional(Transactional.TxType.MANDATORY)
    public AdminAction record(Entry entry, LocalDateTime at) {
        AdminAction action = new AdminAction(admin.subject(), admin.username(), entry.action(), entry.targetType(),
                entry.targetId(), entry.snapshot(), entry.category(), entry.userMessage(), entry.internalNote(),
                entry.affected(), at);
        em.persist(action);
        em.flush();
        return action;
    }

    /** Newest first. */
    public Page list(Filter filter, int page, int size) {
        StringBuilder where = new StringBuilder(" WHERE 1 = 1");
        if (filter.action() != null) where.append(" AND a.action = :action");
        if (filter.targetType() != null) where.append(" AND a.targetType = :targetType");
        if (filter.targetId() != null) where.append(" AND a.targetId = :targetId");
        if (filter.admin() != null) where.append(" AND LOWER(a.adminUsername) = :admin");

        var count = em.createQuery("SELECT COUNT(a) FROM AdminAction a" + where, Long.class);
        var rows = em.createQuery("SELECT a FROM AdminAction a" + where + " ORDER BY a.createdAt DESC, a.id DESC",
                AdminAction.class);
        List<jakarta.persistence.TypedQuery<?>> queries = new ArrayList<>(List.of(count, rows));
        for (var query : queries) {
            if (filter.action() != null) query.setParameter("action", filter.action());
            if (filter.targetType() != null) query.setParameter("targetType", filter.targetType());
            if (filter.targetId() != null) query.setParameter("targetId", filter.targetId());
            if (filter.admin() != null) query.setParameter("admin", filter.admin().toLowerCase());
        }
        return new Page(page, size, count.getSingleResult(),
                rows.setFirstResult(page * size).setMaxResults(size).getResultList());
    }
}
