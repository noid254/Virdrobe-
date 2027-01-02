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
    <div className="max-w-[1240px] mx-auto px-4 sm:px-[max(16px,3vw)] pt-6 sm:pt-10 pb-6">
      <header>
        <h1 className="font-serif-editorial text-[36px] sm:text-[52px] leading-[1.05] text-fiti-ink">
          {greeting()}, {first}.
        </h1>
        <p className="mt-2 text-[15px] text-fiti-mute">
          {weather ? `${weather.tempC}°C and ${weather.label.toLowerCase()} in ${weather.place}${weather.rain ? ', rain likely' : ''}. Here's what to wear.` : 'Here is what to wear today, from your closet.'}
        </p>
      </header>

      {needsSetup && (
        <button onClick={onSetup} className="mt-5 w-full text-left rounded-[18px] bg-fiti-ink text-white p-4 sm:p-5 flex items-center justify-between gap-4">
          <span>
            <span className="block text-[15px] font-semibold">Finish setting up</span>
            <span className="block text-[13px] text-white/60 mt-0.5">Add your photo and sizes to see clothes on you</span>
          </span>
          <span className="shrink-0 h-10 px-4 rounded-full bg-white text-fiti-ink text-sm font-semibold flex items-center">Continue</span>
        </button>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] items-start">
        <section>
          <h2 className="font-serif-editorial text-[26px] sm:text-[30px] leading-tight text-fiti-ink mb-3">Today's look</h2>
          {twinPhoto && look && (
            <TwinHero key={twinPhoto} onEditTwin={onEditTwin} closet={closet} ctx={ctx} twinPhoto={twinPhoto} sponsor={sponsor} onBuySponsor={onBuySponsor} onOpen={onWearToday} onSetup={onSetup} />
          )}

          {/* Look of the day, laid flat (shown until the person has a twin photo) */}
          <div hidden={!!(twinPhoto && look)} className="rounded-[18px] overflow-hidden bg-fiti-surf">
            {look ? (
              <>
                <div className="grid gap-px bg-fiti-line" style={{ gridTemplateColumns: `repeat(${Math.min(4, outfitItems(look).length)}, minmax(0, 1fr))` }}>
                  {outfitItems(look).map((g) => (
                    <img key={g.id} src={g.cutoutImageUrl || g.imageUrl} alt={g.title} className="aspect-[3/4] w-full object-cover bg-fiti-surf" />
                  ))}
                </div>
                <div className="p-4 sm:p-5 bg-white border border-t-0 border-fiti-line rounded-b-[18px]">
                  <p className="text-[13px] text-fiti-mute">From your closet</p>
                  <h3 className="text-[24px] leading-tight text-fiti-ink font-serif-editorial mt-0.5">{outfitTitle(ctx)}</h3>
                  <p className="text-[14px] text-fiti-mute mt-1">
                    {weather ? `Picked for ${weather.tempC}°C${weather.rain ? ' and rain' : ''}.` : 'Picked from your closet.'}
                  </p>
                  {why && (
                    <ul className="mt-3 space-y-1 text-[14px] text-fiti-ink list-disc pl-4">
                      {outfitItems(look).map((g) => (<li key={g.id}>{g.title}</li>))}
                      {look.reasons.map((r) => (<li key={r} className="text-fiti-mute">{r}</li>))}
                    </ul>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2.5">
                    <button onClick={() => onWearToday(look)} className="h-11 px-5 rounded-full bg-fiti-ink text-white text-sm font-semibold flex items-center justify-center gap-1.5">
                      <Sparkles className="w-4 h-4" /> Try it on
                    </button>
                    <button onClick={() => setWhy((v) => !v)} className="h-11 px-5 rounded-full border border-fiti-line text-fiti-ink text-sm font-semibold flex items-center justify-center gap-1.5">
                      <Info className="w-4 h-4" /> {why ? 'Hide why' : 'Why these'}
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="p-8 text-center">
                <Shirt className="w-9 h-9 mx-auto text-fiti-mute" />
                <h3 className="mt-3 text-[24px] text-fiti-ink font-serif-editorial">{closet.length ? 'Almost there' : 'Start your closet'}</h3>
                <p className="mt-1 text-[14px] text-fiti-mute max-w-sm mx-auto">
                  {closet.length
                    ? 'Add a top and trousers (or a dress) and your daily look appears here.'
                    : 'Photograph a few pieces you own. Fiti then builds outfits for the weather and the occasion.'}
                </p>
                <button onClick={onAdd} className="mt-4 h-11 px-6 rounded-full bg-fiti-ink text-white text-sm font-semibold">Add a piece</button>
              </div>
            )}
          </div>
        </section>

        <section>
          <h2 className="font-serif-editorial text-[26px] sm:text-[30px] leading-tight text-fiti-ink mb-3">What next</h2>
          <div className="grid grid-cols-2 gap-3">
            {tiles.map(({ label, sub, Icon, dark, go }) => (
              <button
                key={label}
                onClick={go}
                className={`text-left rounded-[18px] p-4 min-h-[118px] flex flex-col justify-between transition ${dark ? 'bg-fiti-ink text-white' : 'bg-fiti-surf text-fiti-ink hover:bg-fiti-line/70'}`}
              >
                <Icon className="w-6 h-6" strokeWidth={1.7} />
                <span>
                  <span className="block text-[15px] font-semibold">{label}</span>
                  <span className={`block text-[13px] ${dark ? 'text-white/60' : 'text-fiti-mute'}`}>{sub}</span>
                </span>
              </button>
            ))}
          </div>

          {closet.some((g) => g.demo) && (
            <div className="mt-4 rounded-[18px] bg-fiti-tint p-4">
              <p className="text-[15px] font-semibold text-fiti-ink">You're using a sample closet</p>
              <p className="mt-1 text-[14px] text-fiti-mute">These are stock photos so you can try the app. Add your own clothes for outfits that are truly yours.</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={onAdd} className="h-10 px-4 rounded-full bg-fiti-ink text-white text-sm font-semibold">Add my clothes</button>
                <button onClick={onClearSamples} className="h-10 px-4 rounded-full bg-white border border-fiti-line text-sm font-semibold text-fiti-ink">Remove samples</button>
              </div>
            </div>
          )}

          <button onClick={onDiscover} className="mt-4 w-full flex items-center justify-between gap-3 rounded-[18px] border border-fiti-line p-4 text-left hover:bg-fiti-surf transition">
            <span>
              <span className="block text-[15px] font-semibold text-fiti-ink">New pieces that fit you</span>
              <span className="block text-[13px] text-fiti-mute">From sellers near you, only in your size</span>
            </span>
            <Compass className="w-5 h-5 text-fiti-acc shrink-0" />
          </button>
        </section>
      </div>

      {looks.length > 0 && (
        <section className="mt-10">
          <h2 className="font-serif-editorial text-[26px] sm:text-[30px] leading-tight text-fiti-ink mb-3">Your saved looks</h2>
          <div className="flex gap-3 overflow-x-auto snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
            {looks.map((l) => (
              <button key={l.id} onClick={() => onOpenLook(l)} className="snap-start shrink-0 w-[44vw] max-w-[200px] text-left">
                <div className="aspect-[3/4] rounded-[18px] overflow-hidden bg-fiti-surf">
                  <img src={l.renderUrl || l.items[0]?.imageUrl} alt={l.name} className="w-full h-full object-cover object-top" />
                </div>
                <p className="mt-2 text-[14px] font-medium text-fiti-ink truncate">{l.name}</p>
                <p className="text-[13px] text-fiti-mute">{l.items.length} pieces</p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
