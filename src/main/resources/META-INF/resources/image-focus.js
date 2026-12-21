window.coverFocus = response => ({
  x: Number(response.headers.get("X-Focus-X") ?? .5),
  y: Number(response.headers.get("X-Focus-Y") ?? .5),
  rotation: Number(response.headers.get("X-Focus-Rotation") ?? 0),
  zoom: Number(response.headers.get("X-Focus-Zoom") ?? 1)
});

// Project the four frame corners into the original image's axes. This is
// the minimum scale that fills the frame without blank corners at any angle.
window.cropGeometry = (image, focus) => {
  const { clientWidth: w, clientHeight: h, naturalWidth: iw, naturalHeight: ih } = image;
  const radians = (focus.rotation || 0) * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  const spanX = w * Math.abs(c) + h * Math.abs(s);
  const spanY = w * Math.abs(s) + h * Math.abs(c);
  const scale = Math.max(spanX / iw, spanY / ih) * Math.min(3, Math.max(1, focus.zoom || 1));
  const width = iw * scale, height = ih * scale;
  const halfX = spanX / (2 * width), halfY = spanY / (2 * height);
  const clamp = (point, half) => Math.min(1 - half, Math.max(half, point));
  return { width, height, halfX, halfY, x: clamp(focus.x, halfX), y: clamp(focus.y, halfY), clamp, c, s };
};

function rotatePreview(image, focus, w, h) {
  const { width, height, x, y, c, s } = window.cropGeometry(image, focus);
  const tx = w / 2 - c * width * x + s * height * y;
  const ty = h / 2 - s * width * x - c * height * y;
  // Map the whole source into the frame and clip in the image's local coordinates.
  const corners = [[0, 0], [w, 0], [w, h], [0, h]].map(([px, py]) => {
    const dx = px - w / 2, dy = py - h / 2;
    return (100 * (x + (c * dx + s * dy) / width)) + "% " +
      (100 * (y + (c * dy - s * dx) / height)) + "%";
  });
  image.style.objectFit = "fill";
  image.style.scale = "1";
  image.style.transformOrigin = "0 0";
  // eslint-disable-next-line i18next/no-literal-string -- CSS geometry
  image.style.transform = "matrix(" + [c * width / w, s * width / w, -s * height / h, c * height / h, tx, ty].join(",") + ")";
  // eslint-disable-next-line i18next/no-literal-string -- CSS geometry
  image.style.clipPath = "polygon(" + corners.join(",") + ")";
}

window.applyImageFocus = function (image, focus) {
  function position(point, frame, scaled) {
    if (!Number.isFinite(point) || scaled <= frame + .001) return 50;
    return Math.max(0, Math.min(100, 100 * (point * scaled - frame / 2) / (scaled - frame)));
  }

  function update() {
    const { clientWidth: w, clientHeight: h, naturalWidth: iw, naturalHeight: ih } = image;
    if (!w || !h || !iw || !ih) return;
    if (focus?.rotation) return rotatePreview(image, focus, w, h);
    image.style.objectFit = "";
    image.style.transform = "";
    const zoom = Math.min(3, Math.max(1, focus?.zoom || 1));
    const scale = Math.max(w / iw, h / ih) * zoom;
    const x = position(focus?.x, w, iw * scale);
    const y = position(focus?.y, h, ih * scale);
    const anchor = `${x}% ${y}%`;
    // Use the same anchor for object-fit and scale so even a flush edge stays fixed.
    image.style.objectPosition = anchor;
    image.style.transformOrigin = anchor;
    image.style.scale = String(zoom);
    const cut = 1 - 1 / zoom;
    // eslint-disable-next-line i18next/no-literal-string -- CSS geometry
    image.style.clipPath = zoom === 1 ? "" : `inset(${y * cut}% ${(100 - x) * cut}% ${(100 - y) * cut}% ${x * cut}% round ${8 / zoom}px)`;
  }

  image.focusObserver?.disconnect();
  image.focusObserver = new ResizeObserver(update);
  image.focusObserver.observe(image);
  update();
};
