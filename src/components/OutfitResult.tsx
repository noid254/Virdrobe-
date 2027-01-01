import React, { useState } from 'react';
import { Garment } from '../types/schema';
import { Outfit, outfitItems } from '../lib/stylist';
import { api, money } from '../lib/api';
import { Bookmark, BookmarkCheck, Check, Loader2, Plus, Sparkles } from 'lucide-react';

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

/** Where each piece floats around the photo, like a lookbook: upper pieces left, lower pieces right. */
const sideOf = (g: Garment): 'left' | 'right' => (g.category === 'bottoms' || g.category === 'shoes' ? 'right' : 'left');

export const OutfitResult: React.FC<Props> = ({ outfit, ownedIds, twinPhoto, hasTwin, saved, initialRender, onRendered, onSave, onBuy, onCreateTwin, title }) => {
  const [render, setRender] = useState<RenderState | null>(initialRender || null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const items = outfitItems(outfit);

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
  const chip = (g: Garment) => {
    const owned = ownedIds.has(g.id);
    const side = sideOf(g);
    return (
      <div key={g.id} className={`flex items-center gap-1.5 ${side === 'right' ? 'flex-row-reverse text-right' : ''}`}>
        <img src={g.cutoutImageUrl || g.imageUrl} alt={g.title} className="w-14 h-14 rounded-2xl object-cover bg-white shadow-md shrink-0" />
        <div className="min-w-0 max-w-[5.5rem]">
          <p className="text-[11px] text-zinc-600">{CAT_LABEL[g.category]}</p>
          <p className="text-xs font-semibold text-zinc-900">{owned ? 'Yours' : money(g.price)}</p>
        </div>
        {owned ? (
          <span className="w-6 h-6 rounded-full bg-[#b8895c] text-white flex items-center justify-center shrink-0" aria-label="In your closet"><Check className="w-3.5 h-3.5" /></span>
        ) : (
          <button onClick={() => onBuy(g)} aria-label={`Buy ${g.title}`} className="w-6 h-6 rounded-full bg-[#b8895c] text-white flex items-center justify-center shrink-0"><Plus className="w-4 h-4" /></button>
        )}
      </div>
    );
  };

  const left = items.filter((g) => sideOf(g) === 'left');
  const right = items.filter((g) => sideOf(g) === 'right');

  return (
    <div className="w-full">
      <div className="px-1">
        <h3 className="text-xl font-serif-editorial text-zinc-900">{title}</h3>
        {outfit.reasons.length > 0 && <p className="mt-0.5 text-xs text-zinc-500">{outfit.reasons.slice(0, 3).join(' · ')}</p>}
      </div>

      <div className="mt-3 relative rounded-[2rem] overflow-hidden bg-[#ebe8e3] aspect-[3/4.3]">
        {photo ? (
          <img src={photo} alt={render ? 'AI preview of this outfit on you' : 'Your twin'} className="absolute inset-0 w-full h-full object-cover object-top" />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-8 text-zinc-500 text-xs gap-2">
            <Sparkles className="w-6 h-6" /> Create your digital twin to see this look on you.
          </div>
        )}
        {render && <span className="absolute bottom-3 left-3 text-[10px] px-2.5 py-1 rounded-full bg-black/70 text-white">AI preview</span>}
        <div className="absolute top-3 left-3 flex flex-col gap-2.5">{left.map(chip)}</div>
        <div className="absolute right-3 bottom-14 flex flex-col gap-2.5 items-end">{right.map(chip)}</div>
        {busy && (
          <div className="absolute inset-0 bg-white/70 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center px-6">
            <Loader2 className="w-6 h-6 animate-spin text-zinc-900" />
            <p className="text-xs text-zinc-700">Dressing you. This takes about a minute the first time.</p>
          </div>
        )}
      </div>

      {error && <p className="mt-3 text-xs rounded-2xl bg-rose-50 border border-rose-200 text-[#8a6038] p-3">{error}</p>}
      {render && (
        <p className="mt-3 text-[11px] text-zinc-500 px-1">
          {render.skipped.length > 0 && 'Not drawn: ' + render.skipped.map((s) => s.title).join(', ') + '. '}
          The preview is an AI image, so fabric and length are approximate. {render.remainingToday} try-ons left today.
        </p>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <button onClick={tryOn} disabled={busy} className="py-4 rounded-full bg-[#b8895c] text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-60">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {!hasTwin ? 'Create twin' : render ? 'Try again' : 'Try on me'}
        </button>
        <button onClick={() => onSave(outfit, render?.imageUrl || '')} className="py-4 rounded-full bg-black text-white font-semibold text-sm flex items-center justify-center gap-2">
          {saved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
          {saved ? 'Saved' : 'Save look'}
        </button>
      </div>
    </div>
  );
};
