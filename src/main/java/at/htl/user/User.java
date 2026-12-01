package at.htl.user;

import at.htl.party.Party;
import at.htl.profile_picture.ProfilePicture;
import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;

import java.time.LocalDate;
import java.util.Set;

@Entity
@Table(name="users")
@Inheritance(strategy = InheritanceType.JOINED)
public class User {

    public User() {
    }
@Column(name = "device_token")
private String deviceToken;

@JsonIgnore
public String getDeviceToken() { return deviceToken; }
public void setDeviceToken(String deviceToken) { this.deviceToken = deviceToken; }

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "username", unique = true, nullable = true)
    private String username;

    @Column(name = "keycloak_id", unique = true, nullable = true)
    private String keycloakId;

    @Column(name = "display_name")
    private String displayName;

    @Column(name = "distinct_name")
    private String distinctName;

    @Column(name = "profile_confirmation_pending", nullable = false)
    private boolean profileConfirmationPending;

    @JsonIgnore
    public boolean isProfileConfirmationPending() { return profileConfirmationPending; }
    public void setProfileConfirmationPending(boolean value) { profileConfirmationPending = value; }

    private String email;

    @Column(name = "phone_number")
    private String phoneNumber;

    @Column(nullable = true, length = 2000)
    private String biography;

    @Enumerated(EnumType.STRING)
    @Column(name = "gender", length = 32)
    private Gender gender;

    @Column(name = "birth_date")
    private LocalDate birthDate;

    @OneToOne(cascade = CascadeType.ALL, mappedBy = "user")
    @JsonIgnore
    private ProfilePicture profilePicture;

    @ManyToMany(mappedBy = "users")
    @JsonIgnore
    private Set<Party> party;

    /** Private accounts get follow requests and hide their content from non-followers. New accounts are public. */
    @Column(name = "is_private", nullable = false)
    private boolean privateAccount = false;

    @Column(name = "onboarding_pending", nullable = false)
    private boolean onboardingPending;

    public void markOnboardingPending() {
        onboardingPending = true;
    }

    @Column(name = "email_changed_at")
    private java.time.OffsetDateTime emailChangedAt;

    @JsonIgnore
    public java.time.OffsetDateTime getEmailChangedAt() {
        return emailChangedAt;
    }

    public void setEmailChangedAt(java.time.OffsetDateTime emailChangedAt) {
        this.emailChangedAt = emailChangedAt;
    }

    @JsonIgnore
    public boolean isPrivateAccount() {
        return privateAccount;
    }

    public void setPrivateAccount(boolean privateAccount) {
        this.privateAccount = privateAccount;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    @JsonIgnore
    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }

    @JsonIgnore
    public String getKeycloakId() {
        return keycloakId;
    }

    public void setKeycloakId(String keycloakId) {
        this.keycloakId = keycloakId;
    }

    public String getDisplayName() {
        return displayName;
    }

    public void setDisplayName(String displayName) {
        this.displayName = displayName;
    }

    public String getDistinctName() {
        return distinctName;
    }

    public void setDistinctName(String distinctName) {
        this.distinctName = distinctName;
    }

    @JsonIgnore
    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    @JsonIgnore
    public String getPhoneNumber() {
        return phoneNumber;
    }

    public void setPhoneNumber(String phoneNumber) {
        this.phoneNumber = phoneNumber;
    }

    public String getBiography() {
        return biography;
    }

    public void setBiography(String biography) {
        this.biography = biography;
    }

    @JsonIgnore
    public Gender getGender() {
        return gender;
    }

    public void setGender(Gender gender) {
        this.gender = gender;
    }

    @JsonIgnore
    public LocalDate getBirthDate() {
        return birthDate;
    }

    public void setBirthDate(LocalDate birthDate) {
        this.birthDate = birthDate;
    }

    public ProfilePicture getProfilePicture() {
        return profilePicture;
    }

    public void setProfilePicture(ProfilePicture profilePicture) {
        this.profilePicture = profilePicture;
    }

    public Set<Party> getParty() {
        return party;
    }

    public void setParty(Set<Party> party) {
        this.party = party;
    }

}
