package at.htl.settings;

import jakarta.persistence.*;

import java.time.OffsetDateTime;

/** Account preferences. A user without a row has never changed them, so the defaults apply. */
@Entity
@Table(name = "user_settings")
public class UserSettings {

    @Id
    @Column(name = "user_id")
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(name = "theme", nullable = false, length = 10)
    private Theme theme = Theme.SYSTEM;

    // Language & Region: null means "Automatic" (V26).
    @Column(name = "locale", length = 16)
    private String locale;

    @Column(name = "format_region", length = 2)
    private String formatRegion;

    @Column(name = "number_region", length = 2)
    private String numberRegion;

    @Enumerated(EnumType.STRING)
    @Column(name = "date_format", length = 8)
    private DateFormat dateFormat;

    @Enumerated(EnumType.STRING)
    @Column(name = "time_format", length = 8)
    private TimeFormat timeFormat;

    @Enumerated(EnumType.STRING)
    @Column(name = "week_start", length = 8)
    private WeekStart weekStart;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt = OffsetDateTime.now();

    public UserSettings() {
    }

    public UserSettings(Long userId) {
        this.userId = userId;
    }

    public Long getUserId() {
        return userId;
    }

    public Theme getTheme() {
        return theme;
    }

    public void setTheme(Theme theme) {
        this.theme = theme;
        this.updatedAt = OffsetDateTime.now();
    }

    public String getLocale() {
        return locale;
    }

    public String getFormatRegion() {
        return formatRegion;
    }

    public String getNumberRegion() {
        return numberRegion;
    }

    public DateFormat getDateFormat() {
        return dateFormat;
    }

    public TimeFormat getTimeFormat() {
        return timeFormat;
    }

    public WeekStart getWeekStart() {
        return weekStart;
    }

    /** Only the language changes, e.g. when post-login reconciliation adopts a language. */
    public void setLocale(String locale) {
        this.locale = locale;
        this.updatedAt = OffsetDateTime.now();
    }

    public void setLanguageRegion(String locale, String formatRegion, DateFormat dateFormat, TimeFormat timeFormat,
                                  String numberRegion, WeekStart weekStart) {
        this.locale = locale;
        this.formatRegion = formatRegion;
        this.dateFormat = dateFormat;
        this.timeFormat = timeFormat;
        this.numberRegion = numberRegion;
        this.weekStart = weekStart;
        this.updatedAt = OffsetDateTime.now();
    }

    public OffsetDateTime getUpdatedAt() {
        return updatedAt;
    }
}
