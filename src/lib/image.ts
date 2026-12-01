/** Read a photo the person picked, shrink it, and return a JPEG data URL (keeps uploads small and fast on mobile data). */
export async function photoToDataUrl(file: File, maxSide = 1024, quality = 0.85, opts: { person?: boolean } = {}): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Please choose a photo.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is too large (max 25 MB).');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any).catch(() => null);
  if (!bitmap) throw new Error('Could not read that photo. Try a JPG or PNG.');
  if (opts.person) {
    // The try-on model needs a standing, full-body, upright photo. Catch the commonest mistakes here.
    if (bitmap.width >= bitmap.height) throw new Error('Use an upright (portrait) photo of your full body, not a landscape one.');
    if (bitmap.height < 700) throw new Error('That photo is too small. Use the camera at full quality, full body in frame.');
  }
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the photo.');
  ctx.fillStyle = '#ffffff'; // flatten transparency so cut-outs do not turn black
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', quality);
}

/** Turn a data-URL photo a quarter turn (deg = 90 or -90). Used by the photo editors. */
export async function rotateDataUrl(url: string, deg: 90 | -90): Promise<string> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalHeight;
  canvas.height = img.naturalWidth;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not rotate the photo.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((deg * Math.PI) / 180);
  ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
  return canvas.toDataURL('image/jpeg', 0.85);
}
