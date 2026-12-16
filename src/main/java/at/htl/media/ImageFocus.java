package at.htl.media;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public record ImageFocus(@Column(name = "focus_x") double x,
                         @Column(name = "focus_y") double y) {
    public static final ImageFocus CENTER = new ImageFocus(0.5, 0.5);
}
