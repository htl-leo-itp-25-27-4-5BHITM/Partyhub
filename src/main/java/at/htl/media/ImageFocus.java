package at.htl.media;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

@Embeddable
public record ImageFocus(@Column(name = "focus_x") double x,
                         @Column(name = "focus_y") double y,
                         @Column(name = "focus_zoom") double zoom,
                         @Column(name = "focus_rotation") int rotation) {
    public ImageFocus(double x, double y, double zoom) {
        this(x, y, zoom, 0);
    }

    public ImageFocus(double x, double y) {
        this(x, y, 1);
    }

    public boolean valid() {
        return x >= 0 && x <= 1 && y >= 0 && y <= 1 && zoom >= 1 && zoom <= 3
                && rotation >= -180 && rotation <= 180;
    }

    public static final ImageFocus CENTER = new ImageFocus(0.5, 0.5);
}
