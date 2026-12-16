// object-position percentages refer to the overflow, not to the full image.
window.applyImageFocus = function (image, focus) {
  function position(point, frame, scaled) {
    if (!Number.isFinite(point) || scaled <= frame) return 50;
    return Math.max(0, Math.min(100, 100 * (point * scaled - frame / 2) / (scaled - frame)));
  }

  function update() {
    const { clientWidth: w, clientHeight: h, naturalWidth: iw, naturalHeight: ih } = image;
    if (!w || !h || !iw || !ih) return;
    const scale = Math.max(w / iw, h / ih);
    const x = position(focus?.x, w, iw * scale);
    const y = position(focus?.y, h, ih * scale);
    image.style.objectPosition = `${x}% ${y}%`;
  }

  image.focusObserver?.disconnect();
  image.focusObserver = new ResizeObserver(update);
  image.focusObserver.observe(image);
  update();
};
