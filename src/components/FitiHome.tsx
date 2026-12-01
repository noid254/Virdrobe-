import React, { useEffect, useMemo, useState } from 'react';
import { Garment } from '../types/schema';
import { SavedLook } from '../types/account';
import { Outfit, lookOfTheDay, outfitItems, outfitTitle } from '../lib/stylist';
import { Weather, suggestVibe } from '../lib/weather';
import { TwinHero } from './TwinHero';
import { CalendarDays, Compass, Info, Plus, Shirt, Sparkles, WandSparkles } from 'lucide-react';

interface Props {
  name: string;
  closet: Garment[];
  weather: Weather | null;
  looks: SavedLook[];
  twinPhoto?: string;
  sponsor?: Garment;
  onBuySponsor: (g: Garment) => void;
  onEditTwin: () => void;
  needsSetup: boolean;
  onSetup: () => void;
  onClearSamples: () => void;
  onAdd: () => void;
  onMatch: (opts?: { focusPrompt?: boolean }) => void;
  onWearToday: (outfit: Outfit) => void;
  onExploreCloset: () => void;
  onDiscover: () => void;
  onOpenLook: (look: SavedLook) => void;
}

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
};

export const FitiHome: React.FC<Props> = ({ name, closet, weather, looks, twinPhoto, sponsor, onBuySponsor, onEditTwin, needsSetup, onSetup, onClearSamples, onAdd, onMatch, onWearToday, onExploreCloset, onDiscover, onOpenLook }) => {
  const [why, setWhy] = useState(false);
  const ctx = useMemo(
    () => ({ tempC: weather?.tempC ?? null, rain: weather?.rain, vibe: suggestVibe(weather) }),
    [weather]
  );
  const [look, setLook] = useState<Outfit | null>(null);
  useEffect(() => setLook(lookOfTheDay(closet, ctx)), [closet, ctx]);

  const first = name.split(' ')[0] || 'there';
  const tiles = [
    { label: 'Add new clothing', sub: 'Photo to closet', Icon: Plus, dark: true, go: onAdd },
    { label: 'Match an item', sub: 'Create new pairings', Icon: WandSparkles, go: () => onMatch() },
    { label: 'Plan an event look', sub: 'Work, date, wedding', Icon: CalendarDays, go: () => onMatch({ focusPrompt: true }) },
    { label: 'Explore closet', sub: `${closet.filter((g) => !g.demo).length} of your own`, Icon: Shirt, go: onExploreCloset },
  ];

  return (
    <div className="max-w-md mx-auto px-4 py-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl text-zinc-900 font-serif-editorial">{greeting()}, <span className="font-semibold">{first}</span>.</h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            {weather ? `${weather.tempC}°C · ${weather.label} · ${weather.place}${weather.rain ? ' · rain likely' : ''}` : 'Weather not available right now'}
          </p>
        </div>
        <button onClick={onDiscover} className="p-2.5 rounded-full bg-white border border-black/5 text-zinc-700" aria-label="Browse shops that fit you">
          <Compass className="w-5 h-5" />
        </button>
      </div>

      {needsSetup && (
        <button onClick={onSetup} className="mt-4 w-full text-left rounded-2xl bg-black text-white p-4 flex items-center justify-between">
          <span><span className="block text-sm font-semibold">Finish setting up</span><span className="block text-[11px] text-zinc-400">Add your photo and sizes to see clothes on you</span></span>
          <span className="text-lg">→</span>
        </button>
      )}

      {twinPhoto && look && (
        <TwinHero key={twinPhoto} onEditTwin={onEditTwin} closet={closet} ctx={ctx} twinPhoto={twinPhoto} sponsor={sponsor} onBuySponsor={onBuySponsor} onOpen={onWearToday} onSetup={onSetup} />
      )}

      {/* Look of the day (shown until the person has a twin photo) */}
      <div hidden={!!(twinPhoto && look)} className="mt-4 rounded-3xl overflow-hidden border border-black/5 bg-gradient-to-br from-white to-[#f4f2ee]">
        {look ? (
          <>
            <div className="grid" style={{ gridTemplateColumns: `repeat(${Math.min(4, outfitItems(look).length)}, minmax(0, 1fr))` }}>
              {outfitItems(look).map((g) => (
                <img key={g.id} src={g.cutoutImageUrl || g.imageUrl} alt={g.title} className="aspect-[3/4] w-full object-cover bg-white" />
              ))}
            </div>
            <div className="p-4">
              <p className="text-[10px] uppercase tracking-widest text-zinc-500">Look of the day</p>
              <h3 className="text-lg text-zinc-900 font-serif-editorial mt-0.5">{outfitTitle(ctx)}</h3>
              <p className="text-xs text-zinc-500 mt-1">
                {weather ? `Picked for ${weather.tempC}°C${weather.rain ? ' and rain' : ''}.` : 'Picked from your closet.'}
              </p>
              {why && (
                <ul className="mt-3 space-y-1 text-xs text-zinc-700 list-disc pl-4">
                  {outfitItems(look).map((g) => (<li key={g.id}>{g.title}</li>))}
                  {look.reasons.map((r) => (<li key={r} className="text-zinc-500">{r}</li>))}
                </ul>
              )}
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <button onClick={() => onWearToday(look)} className="py-3 rounded-full bg-[#b8895c] text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                  <Sparkles className="w-4 h-4" /> Wear today
                </button>
                <button onClick={() => setWhy((v) => !v)} className="py-3 rounded-full bg-black text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                  <Info className="w-4 h-4" /> {why ? 'Hide' : 'See breakdown'}
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-6 text-center">
            <Shirt className="w-9 h-9 mx-auto text-zinc-500" />
            <h3 className="mt-3 text-lg text-zinc-900 font-serif-editorial">{closet.length ? 'Almost there' : 'Start your closet'}</h3>
            <p className="mt-1 text-xs text-zinc-500">
              {closet.length
                ? 'Add a top and trousers (or a dress) and your daily look appears here.'
                : 'Photograph a few pieces you own. Fiti Closet then builds outfits for the weather and the occasion.'}
            </p>
            <button onClick={onAdd} className="mt-4 px-6 py-3 rounded-full bg-black text-white text-sm font-semibold">Add a piece</button>
          </div>
        )}
      </div>

      {closet.some((g) => g.demo) && (
        <div className="mt-4 rounded-2xl bg-[#b8895c]/10 border border-[#b8895c]/30 p-4">
          <p className="text-sm font-semibold text-zinc-900">You are using a sample closet</p>
          <p className="mt-1 text-xs text-zinc-600">These are stock photos so you can try the app. Add photos of your real clothes for outfits that are truly yours.</p>
          <div className="mt-3 flex gap-2">
            <button onClick={onAdd} className="px-4 py-2 rounded-full bg-black text-white text-xs font-semibold">Add my clothes</button>
            <button onClick={onClearSamples} className="px-4 py-2 rounded-full bg-white border border-black/10 text-xs font-semibold text-zinc-700">Remove samples</button>
          </div>
        </div>
      )}

      <p className="mt-6 text-sm text-zinc-700">What do you want to do?</p>
      <div className="mt-2 grid grid-cols-2 gap-3">
        {tiles.map(({ label, sub, Icon, dark, go }) => (
          <button
            key={label}
            onClick={go}
            className={`text-left rounded-3xl p-4 min-h-[120px] flex flex-col justify-between border ${dark ? 'bg-black text-white border-white' : 'bg-white text-zinc-900 border-black/5'}`}
          >
            <Icon className="w-6 h-6" />
            <span>
              <span className="block text-sm font-semibold">{label}</span>
              <span className={`block text-[11px] ${dark ? 'text-zinc-500' : 'text-zinc-500'}`}>{sub}</span>
            </span>
          </button>
        ))}
      </div>

      {looks.length > 0 && (
        <div className="mt-7">
          <p className="text-sm text-zinc-700">Saved looks</p>
          <div className="mt-2 flex gap-3 overflow-x-auto pb-2 -mx-4 px-4">
            {looks.map((l) => (
              <button key={l.id} onClick={() => onOpenLook(l)} className="shrink-0 w-28 text-left">
                <div className="aspect-[3/4] rounded-2xl overflow-hidden bg-zinc-200 border border-black/5">
                  <img src={l.renderUrl || l.items[0]?.imageUrl} alt={l.name} className="w-full h-full object-cover object-top bg-white" />
                </div>
                <p className="mt-1 text-xs text-zinc-900 truncate">{l.name}</p>
                <p className="text-[10px] text-zinc-500">{l.items.length} pieces</p>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
