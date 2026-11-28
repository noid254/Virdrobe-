/** Read a photo the person picked, shrink it, and return a JPEG data URL (keeps uploads small and fast on mobile data). */
export async function photoToDataUrl(file: File, maxSide = 1024, quality = 0.85): Promise<string> {
  if (!/^image\//.test(file.type)) throw new Error('Please choose a photo.');
  if (file.size > 25 * 1024 * 1024) throw new Error('That photo is too large (max 25 MB).');
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any).catch(() => null);
  if (!bitmap) throw new Error('Could not read that photo. Try a JPG or PNG.');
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
