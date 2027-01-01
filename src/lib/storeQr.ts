import { drawQr, makeQr } from './qr';

/** The public link a store QR opens: the seller's shop page. */
export const shopLink = (handle: string, origin = window.location.origin) => `${origin}/#/u/${encodeURIComponent(handle)}`;

/** A print-ready store poster (PNG): shop name, the QR, and the link written out. */
export async function storePosterBlob(shopName: string, link: string, width = 1240, height = 1754): Promise<Blob> {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  const pad = Math.round(width * 0.08);
  ctx.fillStyle = '#0c0d10';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Small label
  ctx.font = `600 ${Math.round(width * 0.022)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText('S C A N   T O   S H O P', width / 2, pad + width * 0.02);

  // Shop name (shrinks to fit)
  const name = shopName.toUpperCase();
  let size = Math.round(width * 0.11);
  do {
    ctx.font = `700 ${size}px "Playfair Display", Didot, "Bodoni 72", Georgia, serif`;
    size -= 4;
  } while (ctx.measureText(name).width > width - pad * 2 && size > 24);
  ctx.fillText(name, width / 2, pad + width * 0.16);

  // Thin rule
  ctx.fillRect(pad, pad + width * 0.2, width - pad * 2, 2);

  // The code
  const qrSize = Math.round(width * 0.66);
  const qx = Math.round((width - qrSize) / 2);
  const qy = Math.round(pad + width * 0.27);
  drawQr(ctx, makeQr(link, 'Q'), qx, qy, qrSize);

  // Footer
  ctx.fillStyle = '#0c0d10';
  ctx.font = `500 ${Math.round(width * 0.03)}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  ctx.fillText('Point your phone camera here to see what fits you.', width / 2, qy + qrSize + width * 0.08);
  ctx.fillStyle = '#6b6b6b';
  ctx.font = `500 ${Math.round(width * 0.022)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText(link.replace(/^https?:\/\//, ''), width / 2, qy + qrSize + width * 0.13);
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(pad, height - pad - width * 0.05, width - pad * 2, 2);
  ctx.font = `700 ${Math.round(width * 0.024)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillText('V I R D R O B E', width / 2, height - pad);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the poster'))), 'image/png'));
}

/** Save a blob as a file on the device. */
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const fileSafe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop';
