/**
 * A shareable magazine-cover picture of a try-on (1080 x 1350, the 4:5 size Instagram and WhatsApp show best):
 * the shop's name as the masthead, the try-on photo full bleed, and a QR with the sharer's tracked link.
 * Made on the phone with a canvas, so no server work or extra cost.
 */
import { drawQr, makeQr } from './qr';

export interface CoverInput {
  imageUrl: string;
  shopName: string;
  title: string;
  price?: string;
  creatorName?: string;
  link: string;
}

const MASTHEAD = "'Cinzel', 'Bodoni Moda', 'Playfair Display', Didot, Georgia, serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, monospace";
const SANS = "'Plus Jakarta Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // same-origin photos keep working; other sites must allow it or the canvas can't be saved
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load the try-on picture.'));
    img.src = src;
  });
}

function fitText(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, start: number, maxWidth: number, min = 18) {
  let px = start;
  ctx.font = font(px);
  while (ctx.measureText(text).width > maxWidth && px > min) {
    px -= 2;
    ctx.font = font(px);
  }
  return px;
}

function spaced(s: string) {
  return s.toUpperCase().split('').join('\u200A');
}

export async function composeCover(c: CoverInput, W = 1080, H = 1350): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready.catch(() => undefined);
  const img = await loadImage(c.imageUrl);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');

  // Photo, cover-fit, biased a little towards the top so faces stay in frame.
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
  ctx.fillStyle = '#0c0d10';
  ctx.fillRect(0, 0, W, H);
  ctx.drawImage(img, (W - dw) / 2, Math.min(0, (H - dh) * 0.3), dw, dh);

  // Soft dark bands so the type reads on any photo.
  let g = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  g.addColorStop(0, 'rgba(8,8,10,0.72)');
  g.addColorStop(1, 'rgba(8,8,10,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H * 0.3);
  g = ctx.createLinearGradient(0, H * 0.62, 0, H);
  g.addColorStop(0, 'rgba(8,8,10,0)');
  g.addColorStop(1, 'rgba(8,8,10,0.82)');
  ctx.fillStyle = g;
  ctx.fillRect(0, H * 0.62, W, H * 0.38);

  const pad = 64;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.font = `500 22px ${MONO}`;
  ctx.fillText(spaced('Virdrobe · Try-on issue'), W / 2, pad + 6);

  // Masthead: the shop's name.
  ctx.fillStyle = '#ffffff';
  const name = c.shopName.toUpperCase();
  const px = fitText(ctx, name, (p) => `700 ${p}px ${MASTHEAD}`, 150, W - pad * 2, 40);
  ctx.fillText(name, W / 2, pad + 30 + px * 0.9);
  ctx.fillRect(pad, pad + 56 + px * 0.9, W - pad * 2, 2);

  // Bottom left: the piece, the price, who is wearing it.
  const qrBox = 236;
  const textW = W - pad * 2 - qrBox - 32;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  const title = c.title.length > 60 ? `${c.title.slice(0, 57)}…` : c.title;
  const tpx = fitText(ctx, title, (p) => `600 ${p}px ${SANS}`, 46, textW, 24);
  let y = H - pad - qrBox + tpx;
  ctx.fillText(title, pad, y);
  if (c.price) {
    y += 56;
    ctx.font = `500 34px ${MONO}`;
    ctx.fillText(c.price, pad, y);
  }
  if (c.creatorName) {
    y += 48;
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = `500 24px ${SANS}`;
    ctx.fillText(`Worn by ${c.creatorName}`, pad, y);
  }

  // Bottom right: the QR on a white tile.
  const qx = W - pad - qrBox, qy = H - pad - qrBox;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  (ctx as any).roundRect ? (ctx as any).roundRect(qx, qy, qrBox, qrBox, 18) : ctx.rect(qx, qy, qrBox, qrBox);
  ctx.fill();
  drawQr(ctx, makeQr(c.link, 'Q'), qx + 12, qy + 8, qrBox - 24, 2);
  ctx.fillStyle = '#0c0d10';
  ctx.textAlign = 'center';
  ctx.font = `700 15px ${MONO}`;
  ctx.fillText(spaced('Scan to shop'), qx + qrBox / 2, qy + qrBox - 10);

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the cover.'))), 'image/jpeg', 0.92)
  );
}
