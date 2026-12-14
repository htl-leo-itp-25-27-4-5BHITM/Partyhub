package at.htl.notification;

import at.htl.party.Party;
import at.htl.user.User;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;

import java.time.LocalDateTime;

@Entity
@Table(name = "notification")
@TableGenerator(name = "notification")
public class Notification {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recipient_id", nullable = false)
    private User recipient;

    /** Null for system notifications, which come from PartyHub itself (see {@link #type}). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_id")
    private User sender;

    /** Set only for system notifications; notifications caused by a user have no type. */
    @Enumerated(EnumType.STRING)
    @Column(name = "type", length = 32)
    private SystemNotificationType type;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "party_id")
    private Party party;

    @Column(name = "status", nullable = false)
    private String status = "UNREAD"; // UNREAD, READ

    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime created_at;

    @Column(name = "message", nullable = false, length = 1000)
    private String message;

    /** Translation key (e.g. notifications.follow.followsYou); null for notifications stored before V27. */
    @Column(name = "message_key", length = 80)
    private String messageKey;

    /** Values for the key's placeholders: user text (names, titles) is inserted as is, enums as codes. */
    @Convert(converter = MessageParamsConverter.class)
    @Column(name = "message_params", columnDefinition = "text")
    private java.util.Map<String, String> messageParams;

    public Notification() {
    }

    /** A notification from PartyHub without a user as sender and without a party link. */
    public static Notification system(User recipient, SystemNotificationType type, String message) {
        Notification notification = new Notification(recipient, null, null, message);
        notification.type = type;
        return notification;
    }

    /** Sets the translation key and parameters next to the English message. */
    public Notification keyed(String key, java.util.Map<String, String> params) {
        this.messageKey = key;
        this.messageParams = params;
        return this;
    }

    /** Parameter map from name/value pairs; null values are left out. */
    public static java.util.Map<String, String> params(String... namesAndValues) {
        java.util.Map<String, String> params = new java.util.LinkedHashMap<>();
        for (int i = 0; i + 1 < namesAndValues.length; i += 2) {
            if (namesAndValues[i + 1] != null) {
                params.put(namesAndValues[i], namesAndValues[i + 1]);
            }
        }
        return params;
    }

    public String getMessageKey() {
        return messageKey;
    }

    public java.util.Map<String, String> getMessageParams() {
        return messageParams;
    }

    public SystemNotificationType getType() {
        return type;
    }

    public Notification(User recipient, User sender, Party party, String message) {
        this.recipient = recipient;
        this.sender = sender;
        this.party = party;
        this.message = message;
        this.status = "UNREAD";
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public User getRecipient() {
        return recipient;
    }

    public void setRecipient(User recipient) {
        this.recipient = recipient;
    }

    public User getSender() {
        return sender;
    }

    public void setSender(User sender) {
        this.sender = sender;
    }

    public Party getParty() {
        return party;
    }

    public void setParty(Party party) {
        this.party = party;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public LocalDateTime getCreated_at() {
        return created_at;
    }

    public void setCreated_at(LocalDateTime created_at) {
        this.created_at = created_at;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
