// Keep the server's 16 MP raster budget even for 24/48 MP phone photos.
window.photoUpload = (() => {
  const maxBytes = 20 * 1024 * 1024;
  const maxPixels = 16_000_000;
  const apple = file => /^image\/hei[cf](-sequence)?$/i.test(file.type) || /\.hei[cf]$/i.test(file.name);

  function problem(file) {
    if (!file.size) return window.partyhubI18n.t("error.image_empty");
    if (file.size > maxBytes) return window.partyhubI18n.t("error.image_too_large");
    if (!apple(file) && !["image/jpeg", "image/png", "image/gif", "image/webp"].includes(file.type))
      return window.partyhubI18n.t("error.image_type_unsupported");
    return null;
  }

  async function prepare(file) {
    const error = problem(file);
    if (error) throw new Error(error);
    const convert = apple(file);
    if (!convert && file.type !== "image/jpeg") return file;
    let bitmap;
    try {
      try {
        bitmap = await createImageBitmap(file);
      } catch {
        if (!convert) throw new Error();
        const { heicTo } = await import("/vendor/heic-to/heic-to-1.6.7.js");
        bitmap = await heicTo({ blob: file, type: "bitmap" });
      }
      const scale = Math.min(1, Math.sqrt(maxPixels / (bitmap.width * bitmap.height)));
      if (!convert && scale === 1) return file;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.floor(bitmap.width * scale));
      canvas.height = Math.max(1, Math.floor(bitmap.height * scale));
      canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", 0.9));
      canvas.width = canvas.height = 1;
      if (!blob?.size || blob.size > maxBytes) throw new Error();
      return new File([blob], file.name.replace(/\.[^.]*$/, "") + ".jpg", { type: "image/jpeg" });
    } catch {
      throw new Error("Could not read this photo. Try exporting it as a JPEG.");
    } finally {
      bitmap?.close();
    }
  }

  return { problem, prepare };
})();
