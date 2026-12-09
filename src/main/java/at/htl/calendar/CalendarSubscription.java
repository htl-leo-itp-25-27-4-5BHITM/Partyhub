package at.htl.calendar;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "calendar_subscription")
class CalendarSubscription {
    @Id
    @Column(name = "user_id")
    Long userId;

    @Column(name = "token_hash", length = 64, nullable = false, unique = true)
    String tokenHash;
}
