import React, { useState } from 'react';
import { Garment } from '../types/schema';
import { Outfit, outfitItems } from '../lib/stylist';
import { api } from '../lib/api';
import { Bookmark, BookmarkCheck, Loader2, ShoppingBag, Sparkles } from 'lucide-react';

export interface RenderState {
  imageUrl: string;
  skipped: { id: string; title: string; reason: string }[];
  notes: string[];
  remainingToday: number;
}

interface Props {
  outfit: Outfit;
  ownedIds: Set<string>;
  twinPhoto?: string;
  hasTwin: boolean;
  saved: boolean;
  initialRender?: RenderState | null;
  onRendered?: (outfitId: string, r: RenderState) => void;
  onSave: (outfit: Outfit, renderUrl: string) => void;
  onBuy: (garment: Garment) => void;
  onCreateTwin: () => void;
  title: string;
}

const CAT_LABEL: Record<Garment['category'], string> = {
  tops: 'Top', bottoms: 'Bottom', outerwear: 'Jacket', shoes: 'Shoes', dresses: 'Dress',
};

export const OutfitResult: React.FC<Props> = ({ outfit, ownedIds, twinPhoto, hasTwin, saved, initialRender, onRendered, onSave, onBuy, onCreateTwin, title }) => {
  const [render, setRender] = useState<RenderState | null>(initialRender || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = outfitItems(outfit);
  const shopItems = items.filter((g) => !ownedIds.has(g.id));

  const tryOn = async () => {
    if (!hasTwin) return onCreateTwin();
    setBusy(true);
    setError('');
    try {
      const r = await api<any>('/api/generate-outfit', { body: { garmentIds: items.map((g) => g.id) } });
      const next: RenderState = { imageUrl: r.imageUrl, skipped: r.skipped || [], notes: r.notes || [], remainingToday: r.remainingToday };
      setRender(next);
      onRendered?.(outfit.id, next);
    } catch (e: any) {
      setError(e.message || 'The try-on did not work. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const photo = render?.imageUrl || twinPhoto;

  return (
    <div className="w-full">
      <div className="flex items-baseline justify-between px-1">
        <h3 className="text-lg font-serif-editorial text-white">{title}</h3>
        <span className="text-[11px] text-zinc-500">{items.length} pieces</span>
      </div>
      {outfit.reasons.length > 0 && (
        <p className="px-1 mt-0.5 text-xs text-zinc-400">{outfit.reasons.slice(0, 3).join(' · ')}</p>
      )}

      <div className="mt-3 grid grid-cols-5 gap-3">
        {/* Photo: the person's twin, or the AI preview once rendered */}
        <div className="col-span-3 relative rounded-3xl overflow-hidden bg-zinc-900 border border-white/10 aspect-[3/4.4]">
          {photo ? (
            <img src={photo} alt={render ? 'AI preview of this outfit on you' : 'Your twin'} className="w-full h-full object-cover object-top" />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-4 text-zinc-400 text-xs gap-2">
              <Sparkles className="w-6 h-6 text-zinc-500" />
              Create your digital twin to see this on you.
            </div>
          )}
          {render && <span className="absolute top-2 left-2 text-[10px] px-2 py-1 rounded-full bg-black/70 text-zinc-200">AI preview</span>}
          {busy && (
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center px-4">
              <Loader2 className="w-6 h-6 animate-spin text-white" />
              <p className="text-xs text-zinc-200">Dressing you. This takes about a minute the first time.</p>
            </div>
          )}
        </div>

        {/* The pieces */}
        <ul className="col-span-2 flex flex-col gap-2 min-w-0">
          {items.map((g) => {
            const owned = ownedIds.has(g.id);
            const notShown = render?.skipped.find((s) => s.id === g.id);
            return (
              <li key={g.id} className="flex items-center gap-2 rounded-2xl bg-white/[0.06] border border-white/10 p-1.5">
                <img src={g.cutoutImageUrl || g.imageUrl} alt="" className="w-11 h-11 rounded-xl object-cover bg-white shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] uppercase tracking-wide text-zinc-500">{CAT_LABEL[g.category]}</p>
                  <p className="text-xs text-white truncate">{g.title}</p>
                  <p className="text-[10px] text-zinc-400">{owned ? 'In your closet' : `$${g.price}`}{notShown ? ' · not drawn' : ''}</p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {error && <p className="mt-3 text-xs rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-200 p-3">{error}</p>}
      {render && (
        <p className="mt-3 text-[11px] text-zinc-400 px-1">
          {render.skipped.length > 0 && 'Not drawn: ' + render.skipped.map((s) => s.title).join(', ') + '. '}
          The preview is an AI image, so fabric and length are approximate. {render.remainingToday} try-ons left today.
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button
          onClick={tryOn}
          disabled={busy}
          className="py-3.5 rounded-full bg-[#c9a27e] text-black font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {!hasTwin ? 'Create twin' : render ? 'Try again' : 'Try on me'}
        </button>
        <button
          onClick={() => onSave(outfit, render?.imageUrl || '')}
          className="py-3.5 rounded-full bg-white text-black font-semibold text-sm flex items-center justify-center gap-2"
        >
          {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          {saved ? 'Saved' : 'Save look'}
        </button>
      </div>

      {shopItems.length > 0 && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
          <p className="text-xs font-semibold text-white flex items-center gap-1.5"><ShoppingBag className="w-3.5 h-3.5 text-[#c9a27e]" /> New pieces in this look</p>
          <div className="mt-2 space-y-2">
            {shopItems.map((g) => (
              <div key={g.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate text-zinc-200">{g.title} <span className="text-zinc-500">· {g.sellerName}</span></span>
                <button onClick={() => onBuy(g)} className="shrink-0 px-3 py-1.5 rounded-full bg-white/10 border border-white/15 text-white font-semibold">Buy ${g.price}</button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
