package at.htl.support;

import jakarta.persistence.*;
import org.hibernate.annotations.OnDelete;
import org.hibernate.annotations.OnDeleteAction;

import java.time.LocalDateTime;

/** One message of a ticket, from its user or from the team. Never changed after it was written. */
@Entity
@Table(name = "support_message", indexes = @Index(name = "support_message_ticket_idx", columnList = "ticket_id, id"))
public class SupportMessage {

    public enum Author { USER, TEAM }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ticket_id", nullable = false, updatable = false)
    @OnDelete(action = OnDeleteAction.CASCADE)
    SupportTicket ticket;

    @Enumerated(EnumType.STRING)
    @Column(name = "author", nullable = false, length = 8, updatable = false)
    Author author;

    /** Admins are Keycloak-only accounts: stored by token subject and username. Null for the user's messages. */
    @Column(name = "admin_sub", updatable = false)
    String adminSub;

    @Column(name = "admin_username", updatable = false)
    String adminUsername;

    @Column(name = "body", nullable = false, length = 2000, updatable = false)
    String body;

    @Column(name = "created_at", nullable = false, updatable = false)
    LocalDateTime createdAt;

    protected SupportMessage() {
    }

    SupportMessage(SupportTicket ticket, Author author, String adminSub, String adminUsername, String body,
                   LocalDateTime createdAt) {
        this.ticket = ticket;
        this.author = author;
        this.adminSub = adminSub;
        this.adminUsername = adminUsername;
        this.body = body;
        this.createdAt = createdAt;
    }

    public Long getId() { return id; }
    public Author getAuthor() { return author; }
    public String getAdminUsername() { return adminUsername; }
    public String getBody() { return body; }
    public LocalDateTime getCreatedAt() { return createdAt; }
}
