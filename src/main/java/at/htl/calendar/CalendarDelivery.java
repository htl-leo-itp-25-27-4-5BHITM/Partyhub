package at.htl.calendar;

import jakarta.persistence.*;

import java.time.Instant;

@Entity
@Table(name = "google_calendar_delivery")
class CalendarDelivery {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    Long id;

    @Column(name = "user_id", nullable = false)
    Long userId;

    @Column(name = "party_id", nullable = false)
    Long partyId;

    @Column(length = 64, nullable = false)
    String generation;

    int attempts;

    @Column(name = "next_attempt", nullable = false)
    Instant nextAttempt;
}
