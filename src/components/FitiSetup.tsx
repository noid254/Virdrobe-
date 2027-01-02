import React, { useRef, useState } from 'react';
import { photoToDataUrl } from '../lib/image';
import { SIZES, SizeLabel, Gender, measurementsFromSizes } from '../lib/sizes';
import { Interest } from '../lib/starter';
import { Camera, Check, ChevronLeft, ImagePlus, Loader2, Lock } from 'lucide-react';

export interface SetupResult {
  photo: string;
  gender: Gender;
  heightCm: number;
  topSize: SizeLabel;
  bottomSize: SizeLabel;
  interests: Interest[];
  measurements: ReturnType<typeof measurementsFromSizes>;
}

const INTERESTS: { id: Interest; label: string; emoji: string; womenOnly?: boolean }[] = [
  { id: 'dresses', label: 'Dresses', emoji: '👗', womenOnly: true },
  { id: 'tops', label: 'Tops', emoji: '👕' },
  { id: 'bottoms', label: 'Trousers & skirts', emoji: '👖' },
  { id: 'outerwear', label: 'Jackets', emoji: '🧥' },
  { id: 'shoes', label: 'Shoes', emoji: '👟' },
];

interface Props {
  name: string;
  saving: boolean;
  error?: string;
  onFinish: (r: SetupResult) => void;
  onSkip: () => void;
}

export const FitiSetup: React.FC<Props> = ({ name, saving, error, onFinish, onSkip }) => {
  const [step, setStep] = useState(0);
  const [photo, setPhoto] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [gender, setGender] = useState<Gender>('women');
  const [height, setHeight] = useState('165');
  const [top, setTop] = useState<SizeLabel>('M');
  const [bottom, setBottom] = useState<SizeLabel>('M');
  const [interests, setInterests] = useState<Interest[]>(['tops', 'bottoms']);
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  const heightCm = parseInt(height, 10);
  const heightOk = heightCm >= 120 && heightCm <= 220;

  const pick = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    setPhotoNote('');
    try {
      const url = await photoToDataUrl(file, 1536, 0.9, { person: true });
      const probe = new Image();
      await new Promise<void>((ok) => { probe.onload = () => ok(); probe.onerror = () => ok(); probe.src = url; });
      if (probe.width && probe.height < probe.width * 1.2) {
        setPhotoNote('This looks wide. A tall photo showing you from head to toe works best.');
      }
      setPhoto(url);
    } catch (e: any) {
      setPhotoNote(e.message || 'Could not read that photo.');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (id: Interest) =>
    setInterests((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const finish = () =>
    onFinish({
      photo, gender, heightCm, topSize: top, bottomSize: bottom,
      interests: interests.filter((i) => !(gender === 'men' && i === 'dresses')),
      measurements: measurementsFromSizes({ gender, heightCm, topSize: top, bottomSize: bottom }),
    });

  const sizeChip = (on: boolean) =>
    `min-w-[3rem] px-3 py-2.5 rounded-full text-sm font-semibold border transition ${on ? 'bg-fiti-ink text-white border-black' : 'bg-white text-zinc-700 border-black/10'}`;

  const canNext = step === 0 ? !!photo : step === 1 ? heightOk : interests.length > 0;
  const titles = ['Your photo', 'Your sizes', 'What do you love?'];

  return (
    <div className="fixed inset-0 z-[60] bg-white text-zinc-900 overflow-y-auto">
      <div className="max-w-md mx-auto px-5 pt-5 pb-10 min-h-full flex flex-col">
        <div className="flex items-center justify-between h-10">
          {step > 0 ? (
            <button onClick={() => setStep(step - 1)} className="p-2 -ml-2" aria-label="Back"><ChevronLeft className="w-5 h-5" /></button>
          ) : <span />}
          <button onClick={onSkip} className="text-xs text-zinc-500 underline">Skip for now</button>
        </div>

        <div className="flex gap-1.5 mt-2" aria-label={`Step ${step + 1} of 3`}>
          {[0, 1, 2].map((i) => <span key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-black' : 'bg-black/10'}`} />)}
        </div>

        <h1 className="mt-6 text-2xl font-serif-editorial">{step === 0 ? `Hi ${name.split(' ')[0] || 'there'}, let's see you` : titles[step]}</h1>

        <div className="mt-4 flex-1">
          {step === 0 && (
            <>
              <p className="text-sm text-zinc-600">Upload a full-body photo: stand straight facing the camera, arms relaxed at your sides, head to shoes in frame, plain wall, good light. No props, no leaning, no mirror selfies. Fitted clothes work best.</p>
              {photo ? (
                <div className="mt-4 relative mx-auto w-52 aspect-[3/4.4] rounded-3xl overflow-hidden bg-zinc-200">
                  <img src={photo} alt="Your photo" className="w-full h-full object-cover object-top" />
                  <button onClick={() => setPhoto('')} className="absolute bottom-2 left-1/2 -translate-x-1/2 px-3 py-1.5 rounded-full bg-black/70 text-white text-xs">Change photo</button>
                </div>
              ) : (
                <div className="mt-4 grid grid-cols-2 gap-3">
                  <button disabled={busy} onClick={() => camera.current?.click()} className="aspect-[4/3] rounded-3xl bg-fiti-ink text-white flex flex-col items-center justify-center gap-2 text-sm font-semibold">
                    {busy ? <Loader2 className="w-6 h-6 animate-spin" /> : <Camera className="w-6 h-6" />} Take photo
                  </button>
                  <button disabled={busy} onClick={() => gallery.current?.click()} className="aspect-[4/3] rounded-3xl bg-white border border-black/10 flex flex-col items-center justify-center gap-2 text-sm font-semibold">
                    <ImagePlus className="w-6 h-6" /> From gallery
                  </button>
                </div>
              )}
              <input ref={camera} type="file" accept="image/*" capture="user" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
              {photoNote && <p className="mt-3 text-xs text-fiti-acc bg-fiti-tint border border-fiti-acc/20 rounded-xl px-3 py-2">{photoNote}</p>}
              <p className="mt-5 flex items-start gap-2 text-xs text-zinc-500"><Lock className="w-3.5 h-3.5 mt-0.5 shrink-0" /> Only you can see this photo. It is used to show clothes on you, and you can delete it any time.</p>
            </>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-500">I shop for</p>
                <div className="mt-2 flex gap-2">
                  {(['women', 'men'] as Gender[]).map((g) => (
                    <button key={g} onClick={() => { setGender(g); if (g === 'men') setInterests((p) => p.filter((i) => i !== 'dresses')); }} className={sizeChip(gender === g)}>{g === 'women' ? 'Women' : 'Men'}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-xs font-mono uppercase tracking-wider text-zinc-500" htmlFor="h">Height (cm)</label>
                <input id="h" inputMode="numeric" value={height} onChange={(e) => setHeight(e.target.value.replace(/\D/g, '').slice(0, 3))}
                  className="mt-2 w-28 bg-white border border-black/10 rounded-xl px-3.5 py-3 text-base focus:outline-none focus:border-fiti-acc" />
                {!heightOk && <p className="mt-1 text-xs text-rose-600">Enter a height between 120 and 220 cm.</p>}
              </div>
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-500">Usual top size</p>
                <div className="mt-2 flex flex-wrap gap-2">{SIZES.map((s) => <button key={s} onClick={() => setTop(s)} className={sizeChip(top === s)}>{s}</button>)}</div>
              </div>
              <div>
                <p className="text-xs font-mono uppercase tracking-wider text-zinc-500">Usual trousers / skirt size</p>
                <div className="mt-2 flex flex-wrap gap-2">{SIZES.map((s) => <button key={s} onClick={() => setBottom(s)} className={sizeChip(bottom === s)}>{s}</button>)}</div>
              </div>
              <p className="text-xs text-zinc-500">These are estimates from standard sizes. You can enter exact measurements later in Profile for a sharper fit.</p>
            </div>
          )}

          {step === 2 && (
            <>
              <p className="text-sm text-zinc-600">Pick what you want to see. We will start you with a few sample pieces to try on.</p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                {INTERESTS.filter((i) => !(i.womenOnly && gender === 'men')).map((i) => {
                  const on = interests.includes(i.id);
                  return (
                    <button key={i.id} onClick={() => toggle(i.id)} aria-pressed={on}
                      className={`relative text-left rounded-3xl p-4 min-h-[96px] border ${on ? 'bg-fiti-ink text-white border-black' : 'bg-white border-black/5'}`}>
                      <span className="text-2xl">{i.emoji}</span>
                      <span className="block mt-2 text-sm font-semibold">{i.label}</span>
                      {on && <Check className="absolute top-3 right-3 w-4 h-4" />}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {error && <p className="mt-4 text-xs rounded-xl bg-rose-50 border border-rose-200 text-rose-700 p-3">{error}</p>}

        <button
          disabled={!canNext || saving || busy}
          onClick={() => (step < 2 ? setStep(step + 1) : finish())}
          className="mt-6 w-full py-4 rounded-full bg-fiti-ink text-white font-semibold text-sm disabled:opacity-35 flex items-center justify-center gap-2"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          {step < 2 ? (step === 0 && !photo ? 'Add your photo to continue' : 'Continue') : saving ? 'Setting up your closet…' : 'Start'}
        </button>
      </div>
    </div>
  );
};
