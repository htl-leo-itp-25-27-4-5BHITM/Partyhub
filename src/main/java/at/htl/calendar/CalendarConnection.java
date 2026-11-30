package at.htl.calendar;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

@Entity
@Table(name = "google_calendar_connection")
class CalendarConnection {
    @Id
    @Column(name = "user_id")
    Long userId;

    @Column(length = 64)
    String generation;

    @Column(name = "refresh_token", length = 4096)
    String refreshToken;

    @Column(name = "pending_hash", length = 64)
    String pendingHash;

    @Column(name = "pending_until")
    Instant pendingUntil;

    void clearPending() {
        pendingHash = null;
        pendingUntil = null;
    }

    void clearGrant() {
        generation = null;
        refreshToken = null;
    }
}
