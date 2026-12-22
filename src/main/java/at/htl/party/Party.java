package at.htl.party;

import at.htl.invitation.Invitation;
import at.htl.location.Location;
import at.htl.media.Media;
import at.htl.user.User;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.DynamicUpdate;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@Entity
@DynamicUpdate
@TableGenerator(name = "party")
@Table(name = "party")
public class Party {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @ManyToOne
    private User host_user;
    private String title;
    private String theme;
    private LocalDateTime time_start;
    private LocalDateTime time_end;
    @org.hibernate.annotations.Formula("exists (select 1 from party_cover_photo cover where cover.party_id = id)")
    private boolean hasCoverPhoto;
    private Integer max_people;
    private Integer min_age;
    private Integer max_age;
    @Column(length = 500)
    private String website;
    @Column(length = 2000)
    private String description;
    @Column(name = "content_language", nullable = false, length = 35)
    private String contentLanguage = "und";
    private Double fee;
    /** ISO 4217 code of the fee, chosen by the host (V28; existing parties are EUR). */
    @Column(name = "fee_currency", nullable = false, length = 3)
    private String feeCurrency = "EUR";
    @CreationTimestamp
    @Column(name = "created_at", nullable = false, updatable = false)
    private LocalDateTime created_at;
    @JsonIgnore
    @UpdateTimestamp
    @Column(name = "updated_at")
    private Instant updatedAt;
    @OneToMany(mappedBy = "party",
            cascade = CascadeType.ALL,
            orphanRemoval = true,
            fetch = FetchType.EAGER)
    @JsonIgnore
    private List<Media> media = new ArrayList<>();

    @JsonIgnore
    @ManyToMany
    @JoinTable(
            name = "party_user",
            joinColumns = @JoinColumn(name = "party_id"),
            inverseJoinColumns = @JoinColumn(name = "user_id")
    )
    private Set<User> users = new HashSet<>();

    @JsonIgnore
    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @JoinColumn(name = "party_id",  nullable = true)
    private Set<Invitation> invitations = new HashSet<>();


    @ManyToOne
    @JoinColumn(name = "location_id", nullable = false)
    Location location;

    @Column(name = "visibility", nullable = false)
    private String visibility = "PUBLIC";

    @Transient
    private PartySocialService.Summary discoverySocial;

    public PartySocialService.Summary getDiscoverySocial() { return discoverySocial; }
    public void setDiscoverySocial(PartySocialService.Summary summary) { discoverySocial = summary; }

    @Transient
    private String recommendationReason;

    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    public String getRecommendationReason() { return recommendationReason; }
    public void setRecommendationReason(String reason) { recommendationReason = reason; }

    public Party() {}

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public User getHost_user() {
        return host_user;
    }

    public void setHost_user(User host_user) {
        this.host_user = host_user;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public String getTheme() {
        return theme;
    }

    public void setTheme(String theme) {
        this.theme = theme;
    }

    public LocalDateTime getTime_start() {
        return time_start;
    }

    public void setTime_start(LocalDateTime time_start) {
        this.time_start = time_start;
    }

    public LocalDateTime getTime_end() {
        return time_end;
    }

    public void setTime_end(LocalDateTime time_end) {
        this.time_end = time_end;
    }

    public boolean isPast() {
        LocalDateTime end = time_end != null ? time_end : time_start;
        return end != null && !end.isAfter(LocalDateTime.now());
    }

    public Instant getGalleryUploadDeadline() {
        LocalDateTime end = time_end != null ? time_end : time_start;
        return end == null ? null : end.atZone(ZoneId.systemDefault()).toInstant().plus(48, ChronoUnit.HOURS);
    }

    @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.READ_ONLY)
    public boolean getHasCoverPhoto() {
        return hasCoverPhoto;
    }

    public Integer getMax_people() { return max_people; }
    public void setMax_people(Integer max_people) { this.max_people = max_people; }

    public Integer getMin_age() { return min_age; }
    public void setMin_age(Integer min_age) { this.min_age = min_age; }

    public Integer getMax_age() { return max_age; }
    public void setMax_age(Integer max_age) { this.max_age = max_age; }

    public String getContentLanguage() { return contentLanguage; }

    public void setContentLanguage(String contentLanguage) { this.contentLanguage = contentLanguage; }

    public String getDescription() {
        return description;
    }

    public void setDescription(String description) {
        this.description = description;
    }

    public Double getFee() {
        return fee;
    }

    public void setFee(Double fee) {
        this.fee = fee;
    }

    public String getFeeCurrency() {
        return feeCurrency;
    }

    public void setFeeCurrency(String feeCurrency) {
        this.feeCurrency = feeCurrency;
    }

    public LocalDateTime getCreated_at() {
        return created_at;
    }

    public void setCreated_at(LocalDateTime created_at) {
        this.created_at = created_at;
    }

    public List<Media> getMedia() {
        return media;
    }

    public void setMedia(List<Media> media) {
        this.media = media;
    }

    public Set<User> getUsers() {
        return users;
    }

    public void setUsers(Set<User> users) {
        this.users = users;
    }

    public Location getLocation() {
        return location;
    }

    public void setLocation(Location location) {
        this.location = location;
    }

    public String getWebsite() {
        return website;
    }

    public void setWebsite(String website) {
        this.website = website;
    }

    public Set<Invitation> getInvitations() {
        return invitations;
    }

    public void setInvitations(Set<Invitation> invitations) {
        this.invitations = invitations;
    }

    public String getVisibility() {
        return visibility;
    }

    public void setVisibility(String visibility) {
        this.visibility = visibility;
    }
}
