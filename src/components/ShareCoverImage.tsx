import React, { useEffect, useState } from 'react';
import { Download, Loader2, Share2 } from 'lucide-react';
import { composeCover, CoverInput } from '../lib/coverImage';
import { QRCodeBadge } from './QRCodeBadge';
import { downloadBlob, fileSafe } from '../lib/storeQr';

/** Preview of the magazine-cover picture, with Save and Share. Falls back to the plain QR if the photo can't be used. */
export const ShareCoverImage: React.FC<{ cover: CoverInput; onToast: (m: string) => void }> = ({ cover, onToast }) => {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let made = '';
    setBlob(null);
    setFailed(false);
    composeCover(cover)
      .then((b) => {
        if (cancelled) return;
        made = URL.createObjectURL(b);
        setBlob(b);
        setUrl(made);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [cover.imageUrl, cover.link, cover.shopName, cover.title, cover.price, cover.creatorName]); // eslint-disable-line react-hooks/exhaustive-deps

  const filename = `${fileSafe(cover.shopName)}-${fileSafe(cover.title)}-cover.jpg`;
  const file = blob ? new File([blob], filename, { type: 'image/jpeg' }) : null;
  const canShareFile = !!file && typeof navigator !== 'undefined' && !!(navigator as any).canShare?.({ files: [file] });

  if (failed) {
    return (
      <div className="flex flex-col items-center">
        <QRCodeBadge data={cover.link} size={120} label="SCAN TO SHOP" />
        <p className="text-[11px] text-zinc-500 mt-2">This photo can't be made into a cover, so share the QR or the link instead.</p>
      </div>
    );
  }

  return (
    <div className="w-full flex flex-col items-center">
      <div className="w-full max-w-[260px] aspect-[4/5] rounded-2xl overflow-hidden bg-zinc-900 shadow-xl">
        {url ? <img src={url} alt={`${cover.shopName} cover`} className="w-full h-full object-cover" /> : (
          <div className="w-full h-full flex items-center justify-center text-white/70"><Loader2 className="w-6 h-6 animate-spin" /></div>
        )}
      </div>
      <div className="mt-3 flex gap-2 w-full max-w-[260px]">
        <button
          disabled={!blob}
          onClick={() => blob && downloadBlob(blob, filename)}
          className="flex-1 py-2.5 rounded-xl bg-black text-white text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Download className="w-4 h-4" /> Save cover
        </button>
        {canShareFile && (
          <button
            onClick={() =>
              (navigator as any)
                .share({ files: [file], title: cover.title, text: `${cover.title} at ${cover.shopName}: ${cover.link}` })
                .catch((e: any) => e?.name !== 'AbortError' && onToast('Could not open sharing. Save the cover and post it instead.'))
            }
            className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-[#b8895c] text-white text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-4 h-4" /> Share cover
          </button>
        )}
      </div>
    </div>
  );
};
