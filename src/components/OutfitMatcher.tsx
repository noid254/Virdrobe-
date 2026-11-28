import React, { useEffect, useMemo, useState } from 'react';
import { Garment } from '../types/schema';
import { Outfit, PoolItem, Vibe, buildOutfits, outfitTitle, closetGaps } from '../lib/stylist';
import { Weather, suggestVibe } from '../lib/weather';
import { OutfitResult, RenderState } from './OutfitResult';
import { CloudRain, Layers, Plus, Shirt, Shuffle, Snowflake, Sparkles, Sun, X } from 'lucide-react';

interface Props {
  closet: Garment[];
  /** Shop garments that already fit this person (the caller checks fit and stock). */
  shop: Garment[];
  weather: Weather | null;
  twinPhoto?: string;
  hasTwin: boolean;
  isSaved: (outfit: Outfit) => boolean;
  initialAnchorId?: string | null;
  initialOccasion?: string;
  seedOutfit?: Outfit | null;
  autoFocusPrompt?: boolean;
  onAddItem: () => void;
  onSave: (outfit: Outfit, renderUrl: string, occasion: string, name: string) => void;
  onBuy: (garment: Garment) => void;
  onCreateTwin: () => void;
}

const VIBES: { id: Vibe; label: string; Icon: React.ElementType }[] = [
  { id: 'warm', label: 'Warm', Icon: Sun },
  { id: 'cool', label: 'Cool', Icon: Snowflake },
  { id: 'rainy', label: 'Rainy', Icon: CloudRain },
  { id: 'layered', label: 'Layered', Icon: Layers },
];
const IDEAS = ['Work meeting', 'Date night', 'Church', 'Weekend with friends', 'Wedding guest'];

export const OutfitMatcher: React.FC<Props> = ({
  closet, shop, weather, twinPhoto, hasTwin, isSaved, initialAnchorId, initialOccasion, seedOutfit, autoFocusPrompt,
  onAddItem, onSave, onBuy, onCreateTwin,
}) => {
  const [occasion, setOccasion] = useState(initialOccasion || '');
  const [anchorId, setAnchorId] = useState<string | null>(initialAnchorId || null);
  const [picking, setPicking] = useState(false);
  const [vibe, setVibe] = useState<Vibe | null>(() => suggestVibe(weather));
  const [mix, setMix] = useState(false);
  const [results, setResults] = useState<Outfit[] | null>(seedOutfit ? [seedOutfit] : null);
  const [asked, setAsked] = useState<{ occasion: string } | null>(seedOutfit ? { occasion: '' } : null);
  const [which, setWhich] = useState(0);
  const [renders, setRenders] = useState<Record<string, RenderState>>({});

  // The weather arrives after the screen opens: use it unless the person already chose.
  const [touchedVibe, setTouchedVibe] = useState(false);
  useEffect(() => {
    if (!touchedVibe) setVibe(suggestVibe(weather));
  }, [weather, touchedVibe]);

  const anchor = closet.find((g) => g.id === anchorId) || null;
  const ownedIds = useMemo(() => new Set(closet.map((g) => g.id)), [closet]);
  const gaps = closetGaps(closet);
  const canMix = shop.length > 0;

  const generate = () => {
    const pool: PoolItem[] = closet.map((garment) => ({ garment, owned: true }));
    if (mix) for (const garment of shop) if (!ownedIds.has(garment.id)) pool.push({ garment, owned: false });
    const out = buildOutfits(
      pool,
      { tempC: weather?.tempC ?? null, rain: weather?.rain, vibe, occasion },
      { anchor: anchor || undefined, requireNew: mix, count: 3 }
    );
    setResults(out);
    setAsked({ occasion });
    setWhich(0);
  };

  const ctx = { tempC: weather?.tempC ?? null, rain: weather?.rain, vibe, occasion: asked?.occasion };

  if (closet.length === 0) {
    return (
      <div className="max-w-md mx-auto px-5 py-16 text-center">
        <Shirt className="w-10 h-10 mx-auto text-zinc-500" />
        <h2 className="mt-4 text-xl font-serif-editorial text-white">Your closet is empty</h2>
        <p className="mt-2 text-sm text-zinc-400">Add a few pieces and the stylist will put outfits together for you. Start with a top and trousers, or a dress.</p>
        <button onClick={onAddItem} className="mt-6 px-6 py-3 rounded-full bg-white text-black font-semibold text-sm">Add your first piece</button>
      </div>
    );
  }

  return (
    <div className="max-w-md mx-auto px-4 py-5">
      <h2 className="text-2xl font-serif-editorial text-white">Style me</h2>
      <p className="text-xs text-zinc-400 mt-1">Tell the stylist what you are dressing for. It uses today's weather and what is in your closet.</p>

      {/* Prompt + anchor piece */}
      <div className="mt-4 rounded-3xl bg-white/[0.06] border border-white/10 p-4">
        <textarea
          value={occasion}
          onChange={(e) => setOccasion(e.target.value.slice(0, 120))}
          rows={2}
          autoFocus={autoFocusPrompt}
          placeholder="e.g. Style my black jacket for a rainy date night"
          className="w-full bg-transparent text-sm text-white placeholder-zinc-500 resize-none focus:outline-none"
        />
        <div className="flex flex-wrap gap-1.5 mt-1">
          {IDEAS.map((i) => (
            <button key={i} onClick={() => setOccasion(i)} className="px-2.5 py-1 rounded-full bg-white/5 border border-white/10 text-[11px] text-zinc-300">{i}</button>
          ))}
        </div>

        <div className="mt-3">
          {anchor ? (
            <div className="flex items-center gap-3 rounded-2xl bg-white p-2 pr-3 text-black">
              <img src={anchor.cutoutImageUrl || anchor.imageUrl} alt="" className="w-14 h-14 rounded-xl object-contain bg-white" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{anchor.title}</p>
                <p className="text-[11px] text-zinc-600">Build around this piece</p>
              </div>
              <button onClick={() => setAnchorId(null)} className="p-1.5 rounded-full bg-zinc-200" aria-label="Remove piece"><X className="w-4 h-4" /></button>
            </div>
          ) : (
            <button onClick={() => setPicking(true)} className="w-full flex items-center justify-center gap-2 py-3 rounded-2xl border border-dashed border-white/25 text-xs text-zinc-300">
              <Plus className="w-4 h-4" /> Build around one of my pieces (optional)
            </button>
          )}
        </div>
      </div>

      {/* Weather chips */}
      <div className="mt-3 rounded-3xl bg-white/[0.06] border border-white/10 p-3">
        <div className="grid grid-cols-4 gap-1.5">
          {VIBES.map(({ id, label, Icon }) => (
            <button
              key={id}
              onClick={() => { setTouchedVibe(true); setVibe(vibe === id ? null : id); }}
              aria-pressed={vibe === id}
              className={`py-2.5 rounded-2xl text-[11px] font-semibold flex flex-col items-center gap-1 ${vibe === id ? 'bg-white text-black' : 'text-zinc-300'}`}
            >
              <Icon className="w-4 h-4" /> {label}
            </button>
          ))}
        </div>
        {weather && <p className="mt-2 text-center text-[11px] text-zinc-500">{weather.place}: {weather.tempC}°C, {weather.label.toLowerCase()}{weather.rain ? ', rain likely' : ''}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button onClick={() => setMix(false)} aria-pressed={!mix} className={`rounded-2xl p-3 text-left text-xs font-semibold ${!mix ? 'bg-[#c9a27e] text-black' : 'bg-white/5 text-zinc-300'}`}>
            <Shirt className="w-5 h-5 mb-2" /> Use my closet
          </button>
          <button
            onClick={() => canMix && setMix(true)}
            aria-pressed={mix}
            disabled={!canMix}
            className={`rounded-2xl p-3 text-left text-xs font-semibold ${mix ? 'bg-[#c9a27e] text-black' : 'bg-white/5 text-zinc-300'} disabled:opacity-40`}
          >
            <Shuffle className="w-5 h-5 mb-2" /> Mix with new items
            {!canMix && <span className="block mt-1 font-normal text-[10px]">Nothing in the shops fits you yet</span>}
          </button>
        </div>

        <button onClick={generate} className="mt-3 w-full py-3.5 rounded-full bg-[#c9a27e] text-black font-semibold text-sm flex items-center justify-center gap-2">
          <Sparkles className="w-4 h-4" /> Create outfits
        </button>
      </div>

      {/* Results */}
      {results && results.length === 0 && (
        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 text-sm text-zinc-300">
          {mix
            ? 'No outfit with a new piece fits what you asked. Try “Use my closet”, or change the weather chip.'
            : gaps.length
            ? <>The stylist needs {gaps.join(' and ')} to make an outfit. <button onClick={onAddItem} className="underline text-white">Add one</button>.</>
            : 'Nothing in your closet makes a full outfit with that piece. Try removing the piece or adding more clothes.'}
        </div>
      )}

      {results && results.length > 0 && (
        <div className="mt-6">
          <div className="flex gap-2 mb-3">
            {results.map((o, i) => (
              <button key={o.id} onClick={() => setWhich(i)} className={`px-4 py-1.5 rounded-full text-xs font-semibold ${which === i ? 'bg-white text-black' : 'bg-white/5 text-zinc-300 border border-white/10'}`}>
                Look {i + 1}
              </button>
            ))}
          </div>
          <OutfitResult
            key={results[which].id}
            outfit={results[which]}
            title={outfitTitle(ctx)}
            ownedIds={ownedIds}
            twinPhoto={twinPhoto}
            hasTwin={hasTwin}
            saved={isSaved(results[which])}
            initialRender={renders[results[which].id]}
            onRendered={(id, r) => setRenders((p) => ({ ...p, [id]: r }))}
            onSave={(o, url) => onSave(o, url, asked?.occasion || '', outfitTitle(ctx))}
            onBuy={onBuy}
            onCreateTwin={onCreateTwin}
          />
        </div>
      )}

      {/* Piece picker */}
      {picking && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80" onClick={() => setPicking(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md bg-[#12141a] rounded-t-3xl border border-white/15 p-4 max-h-[75dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-base text-white font-semibold">Choose a piece</h3>
              <button onClick={() => setPicking(false)} aria-label="Close" className="p-1 text-zinc-400"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              {closet.map((g) => (
                <button key={g.id} onClick={() => { setAnchorId(g.id); setPicking(false); }} className="text-left">
                  <img src={g.cutoutImageUrl || g.imageUrl} alt="" className="aspect-square w-full rounded-2xl object-cover bg-white" />
                  <p className="mt-1 text-[11px] text-zinc-300 truncate">{g.title}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
