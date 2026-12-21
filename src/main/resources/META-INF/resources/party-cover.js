window.loadPartyCover = async function (image, party, { preview = true } = {}) {
  image.hidden = true;
  if (!party.hasCoverPhoto || party.id == null) return;

  try {
    const response = await (window.authService?.apiCall || fetch)(
      `/api/parties/${encodeURIComponent(party.id)}/cover${preview ? "?variant=preview" : ""}`,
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
      window.applyImageFocus(image, window.coverFocus(response));
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    image.removeAttribute("src");
  }
};
