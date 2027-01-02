import React, { useState } from 'react';
import { Copy, Download, Printer, QrCode } from 'lucide-react';
import { QRCodeBadge } from './QRCodeBadge';
import { downloadBlob, fileSafe, shopLink, storePosterBlob } from '../lib/storeQr';

/** The seller's store QR: opens their public shop page. Download as a poster or print it for the counter. */
export const StoreQrCard: React.FC<{ handle: string; shopName: string; onToast: (m: string) => void }> = ({ handle, shopName, onToast }) => {
  const link = shopLink(handle);
  const [busy, setBusy] = useState(false);

  const download = async () => {
    setBusy(true);
    try {
      downloadBlob(await storePosterBlob(shopName, link), `${fileSafe(shopName)}-store-qr.png`);
    } catch (e: any) {
      onToast(e.message || 'Could not make the poster.');
    } finally {
      setBusy(false);
    }
  };

  const print = async () => {
    // Open the window first, while the tap still counts, so pop-up blockers allow it.
    const w = window.open('', '_blank');
    if (!w) {
      onToast('Allow pop-ups to print, or use Download instead.');
      return;
    }
    setBusy(true);
    try {
      const url = URL.createObjectURL(await storePosterBlob(shopName, link));
      w.document.title = `${shopName} store QR`;
      const img = w.document.createElement('img');
      img.src = url;
      img.style.cssText = 'width:100%;max-width:210mm;display:block;margin:0 auto';
      img.onload = () => { w.focus(); w.print(); };
      w.document.body.style.margin = '0';
      w.document.body.appendChild(img);
    } catch (e: any) {
      w.close();
      onToast(e.message || 'Could not print.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      onToast('Shop link copied.');
    } catch {
      onToast(link);
    }
  };

  return (
    <div className="bg-white/70 border border-black/5 rounded-2xl p-4 flex flex-col sm:flex-row gap-4 items-center">
      <QRCodeBadge data={link} size={132} />
      <div className="flex-1 min-w-0 w-full">
        <h2 className="text-sm font-semibold text-zinc-900 flex items-center gap-1.5"><QrCode className="w-4 h-4" /> Your store QR</h2>
        <p className="text-[11px] text-zinc-500 mt-1">
          Shoppers scan it with any phone camera to open your shop and see only the pieces that fit them. Put it on your counter, rails, bags or Instagram.
        </p>
        <p className="text-[11px] font-mono text-zinc-600 mt-2 truncate">{link.replace(/^https?:\/\//, '')}</p>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button disabled={busy} onClick={download} className="py-2 rounded-xl bg-fiti-ink text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"><Download className="w-3.5 h-3.5" /> Download</button>
          <button disabled={busy} onClick={print} className="py-2 rounded-xl bg-zinc-100 border border-black/10 text-zinc-900 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"><Printer className="w-3.5 h-3.5" /> Print</button>
          <button onClick={copy} className="py-2 rounded-xl bg-zinc-100 border border-black/10 text-zinc-900 text-xs font-semibold flex items-center justify-center gap-1.5"><Copy className="w-3.5 h-3.5" /> Copy link</button>
        </div>
      </div>
    </div>
  );
};
