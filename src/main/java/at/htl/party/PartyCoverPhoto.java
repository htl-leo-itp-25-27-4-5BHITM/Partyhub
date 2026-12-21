package at.htl.party;

import at.htl.media.ImageFocus;
import jakarta.persistence.Embedded;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "party_cover_photo")
class PartyCoverPhoto {
    @Id
    @Column(name = "party_id")
    Long partyId;

    @Column(name = "content_type", nullable = false, length = 32)
    String contentType;

    @Column(name = "image_bytes", nullable = false, columnDefinition = "bytea")
    byte[] imageBytes;

    @Column(name = "preview_type", length = 32)
    String previewType;

    @Column(name = "preview_bytes", columnDefinition = "bytea")
    byte[] previewBytes;
    @Embedded
    ImageFocus focus;

    protected PartyCoverPhoto() {
    }
}
