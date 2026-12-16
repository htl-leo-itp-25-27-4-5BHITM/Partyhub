window.loadPartyCover = async function (image, party) {
  image.hidden = true;
  if (!party.hasCoverPhoto || party.id == null) return;

  try {
    const response = await (window.authService?.apiCall || fetch)(
      `/api/parties/${encodeURIComponent(party.id)}/cover`,
      { authRequired: false },
    );
    if (!response.ok || !image.isConnected) return;

    const blob = await response.blob();
    if (!image.isConnected) return;

    const url = URL.createObjectURL(blob);
    try {
      image.src = url;
      await image.decode();
      image.hidden = false;
      window.applyImageFocus(image, {
        x: Number(response.headers.get("X-Focus-X") ?? 0.5),
        y: Number(response.headers.get("X-Focus-Y") ?? 0.5)
      });
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    image.removeAttribute("src");
  }
};
