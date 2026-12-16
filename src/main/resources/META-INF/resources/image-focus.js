window.coverFocus = response => ({
  x: Number(response.headers.get("X-Focus-X") ?? .5),
  y: Number(response.headers.get("X-Focus-Y") ?? .5),
  zoom: Number(response.headers.get("X-Focus-Zoom") ?? 1)
});

window.applyImageFocus = function (image, focus) {
  function position(point, frame, scaled) {
    if (!Number.isFinite(point) || scaled <= frame + .001) return 50;
    return Math.max(0, Math.min(100, 100 * (point * scaled - frame / 2) / (scaled - frame)));
  }

  function update() {
    const { clientWidth: w, clientHeight: h, naturalWidth: iw, naturalHeight: ih } = image;
    if (!w || !h || !iw || !ih) return;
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
    image.style.clipPath = zoom === 1 ? "" :
      `inset(${y * cut}% ${(100 - x) * cut}% ${(100 - y) * cut}% ${x * cut}% round ${8 / zoom}px)`;
  }

  image.focusObserver?.disconnect();
  image.focusObserver = new ResizeObserver(update);
  image.focusObserver.observe(image);
  update();
};
