import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Garment } from '../types/schema';
import { Outfit, buildOutfits, outfitItems, StyleContext } from '../lib/stylist';
import { api } from '../lib/api';
import { Loader2, Sparkles } from 'lucide-react';

interface Props {
  closet: Garment[];
  ctx: StyleContext;
  twinPhoto?: string;
  /** A paid piece blended into Today's look. Always labelled. */
  sponsor?: Garment;
  onBuySponsor: (g: Garment) => void;
  /** Opens the full outfit page (match, save, buy missing pieces). */
  onOpen: (outfit: Outfit) => void;
  onSetup: () => void;
  onEditTwin?: () => void;
}

const LABELS = ['Today', 'Easy day', 'Smart', 'Evening'];
const OCCASIONS: (string | undefined)[] = [undefined, 'casual', 'smart work', 'dinner evening'];

/** Home: your own AI twin, wearing outfits built from your closet. Swipe through styles. */
export const TwinHero: React.FC<Props> = ({ closet, ctx, twinPhoto, sponsor, onBuySponsor, onOpen, onSetup, onEditTwin }) => {
  // If the sponsored look cannot be dressed (seller out of credits), it quietly drops out.
  const [dropSponsor, setDropSponsor] = useState(false);
  const activeSponsor = dropSponsor ? undefined : sponsor;
  const outfits = useMemo(() => {
    const seen = new Set<string>();
    const out: { label: string; outfit: Outfit }[] = [];
    OCCASIONS.forEach((occ, i) => {
      const pool = closet.map((garment) => ({ garment, owned: true }));
      const withAd = i === 0 && activeSponsor;
      if (withAd) pool.push({ garment: activeSponsor!, owned: false });
      let [o] = buildOutfits(pool, { ...ctx, occasion: occ }, withAd ? { count: 1, anchor: activeSponsor, requireNew: true } : { count: 1 });
      // The ad never costs the person their look: no good match with it means an ad-free Today.
      if (!o && withAd) [o] = buildOutfits(closet.map((garment) => ({ garment, owned: true })), { ...ctx, occasion: occ }, { count: 1 });
      if (o && !seen.has(o.id)) { seen.add(o.id); out.push({ label: LABELS[i], outfit: o }); }
    });
    return out;
  }, [closet, ctx, activeSponsor]);

  const [i, setI] = useState(0);
  const [renders, setRenders] = useState<Record<string, string>>({});
  // Pieces listed in a look but not drawn (shoes, a jacket over a top): shown dimmed so the picture never pretends.
  const [notDrawn, setNotDrawn] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const auto = useRef(false);
  const startX = useRef<number | null>(null);

  const cur = outfits[Math.min(i, outfits.length - 1)];

  const dress = async (o: Outfit) => {
    if (!twinPhoto) return onSetup();
    setBusy(o.id);
    setError('');
    try {
      const r = await api<any>('/api/generate-outfit', { body: { garmentIds: outfitItems(o).map((g) => g.id), placement: !!activeSponsor && outfitItems(o).some((g) => g.id === activeSponsor.id) } });
      setRenders((p) => ({ ...p, [o.id]: r.imageUrl }));
      setNotDrawn((p) => ({ ...p, [o.id]: (r.skipped || []).map((x: any) => x.id) }));
    } catch (e: any) {
      // The advertiser may be out of credits: show the person an ad-free look instead of an error.
      if (activeSponsor && outfitItems(o).some((g) => g.id === activeSponsor.id)) {
        auto.current = false;
        setDropSponsor(true);
      } else {
        setError(e.message || 'Could not dress you right now. Try again in a moment.');
      }
    } finally {
      setBusy(null);
    }
  };

  // Dress today's look once, automatically: it is what the landing page is for. Others are one tap.
  useEffect(() => {
    if (!auto.current && twinPhoto && outfits[0]) {
      auto.current = true;
      dress(outfits[0].outfit);
    }
  }, [twinPhoto, outfits]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!cur) return null;
  const items = outfitItems(cur.outfit);
  const shown = renders[cur.outfit.id] || twinPhoto;
  const ad = activeSponsor && items.some((g) => g.id === activeSponsor.id) ? activeSponsor : undefined;

  return (
    <div className="mt-4 rounded-3xl overflow-hidden border border-black/5 bg-white">
      <div
        className="relative aspect-[3/4] bg-zinc-100 touch-pan-y"
        onTouchStart={(e) => { startX.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          if (startX.current == null) return;
          const dx = e.changedTouches[0].clientX - startX.current;
          startX.current = null;
          if (Math.abs(dx) > 50) setI((v) => Math.max(0, Math.min(outfits.length - 1, v + (dx < 0 ? 1 : -1))));
        }}
      >
        {shown ? (
          <img src={shown} alt="You" className="w-full h-full object-cover object-top" />
        ) : (
          <button onClick={onSetup} className="w-full h-full flex flex-col items-center justify-center text-zinc-500 text-sm gap-2">
            <Sparkles className="w-7 h-7" /> Add your photo to see yourself here
          </button>
        )}
        {busy === cur.outfit.id && (
          <div className="absolute inset-0 bg-white/60 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2 text-sm font-medium text-zinc-800">
            <Loader2 className="w-6 h-6 animate-spin" /> Dressing you…
          </div>
        )}
        {onEditTwin && (
          <button onClick={onEditTwin} className="absolute top-3 right-3 px-3 py-1 rounded-full text-[11px] font-semibold bg-white/85 backdrop-blur text-zinc-800">Edit twin</button>
        )}
        <div className="absolute top-3 left-3 flex gap-1.5">
          {outfits.map((o, k) => (
            <button key={o.outfit.id} onClick={() => setI(k)} className={`px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur ${k === i ? 'bg-fiti-ink text-white' : 'bg-white/80 text-zinc-700'}`}>{o.label}</button>
          ))}
        </div>
        <div className="absolute bottom-3 left-3 right-3 flex gap-1.5 overflow-x-auto">
          {items.map((g) => (
            <div key={g.id} className="relative shrink-0">
              <img src={g.cutoutImageUrl || g.imageUrl} alt={g.title} className={`w-11 h-14 rounded-lg object-cover bg-white shadow border ${ad?.id === g.id ? 'border-fiti-acc border-2' : 'border-white'} ${notDrawn[cur.outfit.id]?.includes(g.id) ? 'opacity-40' : ''}`} />
              {notDrawn[cur.outfit.id]?.includes(g.id) && <span className="absolute bottom-0.5 inset-x-0.5 text-[8px] leading-tight text-center bg-white/90 rounded">not shown</span>}
            </div>
          ))}
        </div>
      </div>
      <div className="p-3 flex items-center gap-2">
        {renders[cur.outfit.id] || busy === cur.outfit.id ? (
          <button onClick={() => onOpen(cur.outfit)} className="flex-1 py-2.5 rounded-full bg-fiti-ink text-white text-sm font-semibold">Open look</button>
        ) : (
          <button onClick={() => dress(cur.outfit)} className="flex-1 py-2.5 rounded-full bg-fiti-acc text-white text-sm font-semibold flex items-center justify-center gap-1.5"><Sparkles className="w-4 h-4" /> Dress me</button>
        )}
      </div>
      {ad && (
        <div className="mx-3 mb-3 flex items-center gap-2 rounded-2xl bg-white p-2.5">
          <img src={ad.imageUrl} alt="" className="w-10 h-12 rounded-lg object-cover bg-white" />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] uppercase tracking-widest text-fiti-acc font-semibold">Sponsored · {ad.sellerName}</p>
            <p className="text-xs font-semibold truncate">{ad.title}</p>
          </div>
          <button onClick={() => onBuySponsor(ad)} className="px-3 py-1.5 rounded-full bg-fiti-ink text-white text-[11px] font-semibold">Order</button>
        </div>
      )}
      {error && <p className="px-4 pb-3 -mt-1 text-xs text-red-600">{error}</p>}
    </div>
  );
};
