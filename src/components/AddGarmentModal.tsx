import React, { useEffect, useRef, useState } from 'react';
import { Garment, UserFitProfile } from '../types/schema';
import { photoToDataUrl, rotateDataUrl } from '../lib/image';
import { Camera, CheckCircle2, ImagePlus, Loader2, X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserFitProfile;
  onSaveGarment: (garment: Garment) => void;
  wardrobe?: { used: number; cap: number };
  /** A photo already taken with the camera: pre-fills the photo step. */
  initialFile?: File | null;
  /** Edit an existing closet piece instead of adding a new one. */
  editing?: Garment | null;
  onDelete?: (id: string) => void;
}

const CATEGORIES: { id: Garment['category']; label: string }[] = [
  { id: 'tops', label: 'Top' },
  { id: 'bottoms', label: 'Trousers / skirt' },
  { id: 'dresses', label: 'Dress' },
  { id: 'outerwear', label: 'Jacket / coat' },
  { id: 'shoes', label: 'Shoes' },
];

const COLOURS: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#111111' },
  { name: 'White', hex: '#f5f5f5' },
  { name: 'Grey', hex: '#8a8d91' },
  { name: 'Beige', hex: '#d8c3a5' },
  { name: 'Brown', hex: '#7a5230' },
  { name: 'Navy', hex: '#1f2a52' },
  { name: 'Blue', hex: '#3b6fd4' },
  { name: 'Green', hex: '#3f8a5a' },
  { name: 'Red', hex: '#c8352f' },
  { name: 'Pink', hex: '#e58fb0' },
  { name: 'Yellow', hex: '#e5c13a' },
  { name: 'Orange', hex: '#e07a2f' },
  { name: 'Purple', hex: '#7a4fb5' },
  { name: 'Print', hex: 'conic-gradient(#c8352f,#e5c13a,#3f8a5a,#3b6fd4,#c8352f)' },
];

const WARMTH = [
  { id: 'light', label: 'Light', fabric: 'Light cotton' },
  { id: 'regular', label: 'Regular', fabric: 'Mixed fabric' },
  { id: 'warm', label: 'Warm', fabric: 'Warm knit' },
] as const;

const STYLES = [
  { id: 'smart', label: 'Smart' },
  { id: 'everyday', label: 'Everyday' },
  { id: 'sporty', label: 'Sporty' },
] as const;

export const AddGarmentModal: React.FC<Props> = ({ isOpen, onClose, userProfile, onSaveGarment, wardrobe, initialFile, editing, onDelete }) => {
  const [photo, setPhoto] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [category, setCategory] = useState<Garment['category'] | ''>('');
  const [colour, setColour] = useState('');
  const [name, setName] = useState('');
  const [warm, setWarm] = useState<(typeof WARMTH)[number]['id']>('regular');
  const [style, setStyle] = useState<(typeof STYLES)[number]['id']>('everyday');
  const [worn, setWorn] = useState(false);
  const [cost, setCost] = useState('');
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setPhoto('');
      setError('');
      setCategory('');
      setColour('');
      setName('');
      setWarm('regular');
      setStyle('everyday');
      setWorn(false);
      setCost('');
      if (editing) {
        setPhoto(editing.imageUrl);
        setCategory(editing.category);
        setColour(COLOURS.find((c) => c.name.toLowerCase() === String(editing.color).toLowerCase())?.name || editing.color);
        setName(editing.title);
        setWarm(WARMTH.find((w) => w.fabric === editing.fabric)?.id || 'regular');
        setStyle(editing.fitType === 'tailored' || editing.tags?.includes('smart') ? 'smart' : editing.tags?.includes('sporty') ? 'sporty' : 'everyday');
        setWorn(editing.photoKind === 'model');
        setCost(editing.price ? String(editing.price) : '');
      }
      if (initialFile) photoToDataUrl(initialFile).then(setPhoto).catch((e) => setError(e.message || 'Could not read that photo.'));
    }
  }, [isOpen, editing?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen) return null;

  const full = !editing && !!wardrobe && wardrobe.used >= wardrobe.cap;
  const label = CATEGORIES.find((c) => c.id === category)?.label || '';
  const ready = !!photo && !!category && !!colour && !full && !busy;

  const onPick = async (file?: File | null) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      setPhoto(await photoToDataUrl(file));
    } catch (e: any) {
      setError(e.message || 'Could not read that photo.');
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (!ready || !category) return;
    const u = userProfile;
    // It is the person's own clothing, so it "fits" them: store a range around their own measurements.
    const garment: Garment = {
      id: `g_closet_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sellerId: u.userId,
      sellerName: `${u.name} (Personal Closet)`,
      sellerBoutiqueType: 'personal_closet',
      sellerLocation: { city: u.location.city, distanceMiles: 0 },
      title: name.trim() || `${colour} ${label.split(' /')[0].toLowerCase()}`,
      brand: '',
      category,
      color: colour,
      fabric: WARMTH.find((w) => w.id === warm)!.fabric,
      condition: 'gently_loved',
      price: Math.max(0, Math.min(10_000_000, Number(cost) || 0)),
      originalRetailPrice: Math.max(0, Number(cost) || 0),
      measurements: {
        chestMin: u.chestInches - 2,
        chestMax: u.chestInches + 2,
        waistMin: u.waistInches - 2,
        waistMax: u.waistInches + 2,
        hipsMin: u.hipsInches - 2,
        hipsMax: u.hipsInches + 2,
        labelSize: 'Mine',
      },
      fitType: style === 'smart' ? 'tailored' : 'regular',
      imageUrl: photo,
      photoKind: worn ? 'model' : 'flat-lay',
      inStock: true,
      isOwnedByUser: true,
      resaleStatus: 'not_listed',
      tags: [style === 'smart' ? 'smart' : style === 'sporty' ? 'sporty' : 'casual', 'closet-addition'],
      createdAt: new Date().toISOString(),
    };
    // Editing keeps the piece's identity (so saved looks and favourites still point at it).
    onSaveGarment(editing ? { ...editing, ...garment, id: editing.id, createdAt: editing.createdAt, demo: photo === editing.imageUrl ? editing.demo : undefined, resaleStatus: editing.resaleStatus, resalePrice: editing.resalePrice, resaleDescription: editing.resaleDescription } : garment);
    onClose();
  };

  const chip = (on: boolean) =>
    `px-3 py-2 rounded-full text-xs font-semibold border transition ${
      on ? 'bg-fiti-ink text-white border-white' : 'bg-white text-zinc-700 border-black/10 hover:border-white/40'
    }`;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-md sm:p-4" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full sm:max-w-lg bg-white border border-black/10 rounded-t-3xl sm:rounded-3xl p-5 shadow-2xl text-zinc-900 max-h-[94dvh] overflow-y-auto"
      >
        <div className="flex items-start justify-between pb-3 border-b border-black/5">
          <div>
            <h3 className="text-lg font-serif-editorial text-zinc-900">{editing ? 'Edit this piece' : 'Add to your closet'}</h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              A clear photo of one piece, laid flat or on a hanger.
              {wardrobe && <span className="ml-1 text-zinc-500">{wardrobe.used}/{wardrobe.cap} used</span>}
            </p>
          </div>
          <button onClick={onClose} className="p-2 -mr-2 text-zinc-500 hover:text-zinc-900" aria-label="Close">
            <X className="w-5 h-5" />
          </button>
        </div>

        {full && (
          <p className="mt-3 text-xs rounded-xl bg-fiti-tint border border-fiti-acc/20 text-fiti-acc p-3">
            Your wardrobe is full ({wardrobe!.cap} items). Remove one, or ask us for 50 more slots (KES 1,000).
          </p>
        )}

        {/* 1. Photo */}
        <div className="mt-4">
          {photo ? (
            <div className="relative mx-auto w-44 aspect-[3/4] rounded-2xl overflow-hidden border border-black/10 bg-white">
              <img src={photo} alt="Your garment" className="w-full h-full object-contain" />
              <button
                onClick={async () => { try { setPhoto(await rotateDataUrl(photo, 90)); } catch (e: any) { setError(e.message); } }}
                className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-black/70 text-white text-[11px] font-semibold"
                aria-label="Rotate photo"
              >
                Rotate
              </button>
              <button
                onClick={() => setPhoto('')}
                className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/70 text-white flex items-center justify-center"
                aria-label="Remove photo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => camera.current?.click()}
                className="aspect-[4/3] rounded-2xl bg-fiti-ink text-white flex flex-col items-center justify-center gap-2 font-semibold text-sm"
              >
                {busy ? <Loader2 className="w-6 h-6 animate-spin" /> : <Camera className="w-6 h-6" />}
                Take photo
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => gallery.current?.click()}
                className="aspect-[4/3] rounded-2xl bg-white border border-black/10 flex flex-col items-center justify-center gap-2 font-semibold text-sm"
              >
                <ImagePlus className="w-6 h-6" />
                From gallery
              </button>
            </div>
          )}
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
          <input ref={gallery} type="file" accept="image/*" hidden onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ''; }} />
          {error && <p className="mt-2 text-xs text-fiti-acc">{error}</p>}
          {photo && (
            <label className="mt-3 flex items-center justify-center gap-2 text-xs text-zinc-700">
              <input type="checkbox" checked={worn} onChange={(e) => setWorn(e.target.checked)} className="accent-fiti-acc" />
              Someone is wearing it in this photo
            </label>
          )}
        </div>

        {/* 2. What is it */}
        <p className="mt-5 text-[11px] font-mono uppercase tracking-wider text-zinc-500">What is it?</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button key={c.id} type="button" onClick={() => setCategory(c.id)} className={chip(category === c.id)}>
              {c.label}
            </button>
          ))}
        </div>

        {/* 3. Colour */}
        <p className="mt-5 text-[11px] font-mono uppercase tracking-wider text-zinc-500">Main colour</p>
        <div className="mt-2 flex flex-wrap gap-2.5">
          {COLOURS.map((c) => (
            <button
              key={c.name}
              type="button"
              onClick={() => setColour(c.name)}
              aria-label={c.name}
              aria-pressed={colour === c.name}
              title={c.name}
              style={{ background: c.hex }}
              className={`w-9 h-9 rounded-full border-2 transition ${colour === c.name ? 'border-fiti-acc scale-110 ring-2 ring-fiti-acc/40' : 'border-zinc-300'}`}
            />
          ))}
        </div>
        {colour && <p className="mt-1.5 text-xs text-zinc-500">{colour}</p>}

        {/* 4. Helps the stylist */}
        <p className="mt-5 text-[11px] font-mono uppercase tracking-wider text-zinc-500">How warm is it?</p>
        <div className="mt-2 flex gap-2">
          {WARMTH.map((w) => (
            <button key={w.id} type="button" onClick={() => setWarm(w.id)} className={chip(warm === w.id)}>
              {w.label}
            </button>
          ))}
        </div>
        <p className="mt-4 text-[11px] font-mono uppercase tracking-wider text-zinc-500">Style</p>
        <div className="mt-2 flex gap-2">
          {STYLES.map((s) => (
            <button key={s.id} type="button" onClick={() => setStyle(s.id)} className={chip(style === s.id)}>
              {s.label}
            </button>
          ))}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Name (optional)</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 60))}
              placeholder="e.g. Church blazer"
              className="mt-1 w-full bg-white border border-black/5 rounded-xl px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-fiti-acc"
            />
          </div>
          <div>
            <label className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">Cost (optional)</label>
            <input
              value={cost}
              inputMode="numeric"
              onChange={(e) => setCost(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
              placeholder="0"
              className="mt-1 w-full bg-white border border-black/5 rounded-xl px-3 py-2.5 text-sm text-zinc-900 placeholder-zinc-400 focus:outline-none focus:border-fiti-acc"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={save}
          disabled={!ready}
          className="mt-5 w-full py-3.5 rounded-2xl bg-fiti-ink text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-35"
        >
          <CheckCircle2 className="w-4 h-4" />
          {!photo ? 'Add a photo first' : !category ? 'Choose what it is' : !colour ? 'Choose a colour' : editing ? 'Save changes' : 'Save to my closet'}
        </button>
        {editing && onDelete && (
          <button
            type="button"
            onClick={() => { if (window.confirm('Remove this piece from your closet?')) { onDelete(editing.id); onClose(); } }}
            className="mt-2 w-full py-2.5 text-xs font-semibold text-zinc-500 underline"
          >
            Remove from my closet
          </button>
        )}
      </div>
    </div>
  );
};
