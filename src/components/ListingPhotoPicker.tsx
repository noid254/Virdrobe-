import React, { useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, MapPin, Sparkles, X } from 'lucide-react';
import { api } from '../lib/api';
import { photoToDataUrl } from '../lib/image';
import { currentPosition } from '../lib/geo';

export interface ListingTags {
  title: string;
  category: string;
  color: string;
  fabric: string;
  labelSize: string;
  sizeRun: string[];
  tags: string[];
}

export interface PhotoChoice {
  /** The picture shoppers see on the listing. */
  imageUrl: string;
  /** Set when imageUrl is the AI render: the seller's real photo, shown beside it. */
  realPhotoUrl?: string;
  source: 'photo' | 'ai_render';
}

interface Props {
  value: PhotoChoice | null;
  onChange: (v: PhotoChoice | null) => void;
  /** Called once per new photo with what the AI read from it. */
  onTags: (t: ListingTags) => void;
  onToast: (m: string) => void;
}

/** Take or upload a real photo of the piece; the AI reads its tags and can make a clean studio render. */
export const ListingPhotoPicker: React.FC<Props> = ({ value, onChange, onTags, onToast }) => {
  const camera = useRef<HTMLInputElement>(null);
  const gallery = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [wantRender, setWantRender] = useState(true);
  const [left, setLeft] = useState<number | null>(null);
  const [shots, setShots] = useState<{ photo: string; render: string } | null>(null);
  const [note, setNote] = useState('');

  useEffect(() => {
    api<{ rendersLeft: number }>('/api/seller/listing-photo').then((r) => setLeft(r.rendersLeft)).catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!value) setShots(null);
  }, [value]);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setNote('');
    try {
      const image = await photoToDataUrl(file, 1280, 0.86);
      const render = wantRender && (left ?? 1) > 0;
      const r = await api<{ photoUrl: string; renderUrl: string; renderError: string; tags: ListingTags | null; tagError: string; rendersLeft: number }>(
        '/api/seller/listing-photo',
        { body: { image, render } }
      );
      setLeft(r.rendersLeft);
      setShots({ photo: r.photoUrl, render: r.renderUrl });
      onChange(r.renderUrl ? { imageUrl: r.renderUrl, realPhotoUrl: r.photoUrl, source: 'ai_render' } : { imageUrl: r.photoUrl, source: 'photo' });
      if (r.tags) onTags(r.tags);
      const notes = [r.tagError && 'Fill in the details yourself: the AI could not read them.', r.renderError].filter(Boolean);
      setNote(notes.join(' '));
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const Thumb: React.FC<{ url: string; label: string; chosen: boolean; onPick: () => void }> = ({ url, label, chosen, onPick }) => (
    <button type="button" onClick={onPick} className={`relative rounded-xl overflow-hidden border-2 ${chosen ? 'border-black' : 'border-transparent opacity-70'}`}>
      <img src={url} alt={label} className="w-full aspect-[3/4] object-cover bg-zinc-100" />
      <span className="absolute bottom-1 left-1 right-1 text-[10px] font-mono uppercase tracking-wider bg-white/90 rounded px-1.5 py-0.5 text-zinc-900">
        {chosen ? `✓ ${label}` : label}
      </span>
    </button>
  );

  return (
    <div className="sm:col-span-2 space-y-2">
      <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={gallery} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

      {!shots && (
        <div className="grid grid-cols-2 gap-2">
          <button type="button" disabled={busy} onClick={() => camera.current?.click()} className="py-6 rounded-2xl border border-dashed border-black/20 bg-white flex flex-col items-center gap-1.5 text-sm text-zinc-900 disabled:opacity-60">
            <Camera className="w-5 h-5" /> Take a photo
          </button>
          <button type="button" disabled={busy} onClick={() => gallery.current?.click()} className="py-6 rounded-2xl border border-dashed border-black/20 bg-white flex flex-col items-center gap-1.5 text-sm text-zinc-900 disabled:opacity-60">
            <ImagePlus className="w-5 h-5" /> Upload a photo
          </button>
        </div>
      )}

      {busy && (
        <p className="flex items-center gap-2 text-xs text-zinc-600"><Loader2 className="w-4 h-4 animate-spin" /> Reading your photo{wantRender ? ' and making the studio render (up to a minute)' : ''}…</p>
      )}

      {shots && value && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2 max-w-xs">
            <Thumb url={shots.photo} label="Your photo" chosen={value.source === 'photo'} onPick={() => onChange({ imageUrl: shots.photo, source: 'photo' })} />
            {shots.render ? (
              <Thumb url={shots.render} label="AI render" chosen={value.source === 'ai_render'} onPick={() => onChange({ imageUrl: shots.render, realPhotoUrl: shots.photo, source: 'ai_render' })} />
            ) : (
              <div className="rounded-xl border border-dashed border-black/10 flex items-center justify-center text-[11px] text-zinc-500 p-2 text-center">No AI render</div>
            )}
          </div>
          <p className="text-[11px] text-zinc-500">Tap the picture shoppers should see. With the AI render, your real photo is shown beside it too.</p>
          <button type="button" onClick={() => onChange(null)} className="text-xs text-zinc-700 underline">Use a different photo</button>
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-zinc-700">
        <input type="checkbox" checked={wantRender} onChange={(e) => setWantRender(e.target.checked)} disabled={left === 0} />
        <Sparkles className="w-3.5 h-3.5" /> Also make a clean AI studio render
        {left != null && <span className="text-zinc-500">({left} left today)</span>}
      </label>
      {note && <p className="text-[11px] text-[#8a6038]">{note}</p>}
    </div>
  );
};

/** Area name plus an optional pin, so shoppers nearby can filter by real distance. */
export const ListingLocation: React.FC<{
  area: string;
  onArea: (v: string) => void;
  pin: { lat: number; lng: number } | null;
  onPin: (p: { lat: number; lng: number } | null) => void;
  onToast: (m: string) => void;
}> = ({ area, onArea, pin, onPin, onToast }) => {
  const [busy, setBusy] = useState(false);
  const locate = async () => {
    setBusy(true);
    try {
      onPin(await currentPosition());
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="sm:col-span-2 space-y-1.5">
      <div className="flex gap-2">
        <input
          required
          className="flex-1 bg-white border border-black/10 rounded-xl px-3 py-2.5 text-base sm:text-sm text-zinc-900 placeholder:text-zinc-600 focus:outline-none focus:border-[#b8895c]"
          placeholder="Area (e.g. Westlands, Nairobi)"
          value={area}
          onChange={(e) => onArea(e.target.value)}
        />
        <button type="button" disabled={busy} onClick={locate} className="shrink-0 px-3 rounded-xl bg-zinc-100 border border-black/10 text-xs font-semibold text-zinc-900 flex items-center gap-1 disabled:opacity-60">
          {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5" />} {pin ? 'Re-pin' : 'Pin my shop'}
        </button>
      </div>
      <p className="text-[11px] text-zinc-500 flex items-center gap-1">
        {pin ? (
          <>
            Pinned. Shoppers see how far away you are and the area name, not your exact spot (rounded to about 100 m).
            <button type="button" onClick={() => onPin(null)} className="ml-1 inline-flex items-center text-zinc-700 underline"><X className="w-3 h-3" /> Remove pin</button>
          </>
        ) : (
          'Pin your shop while you are there so nearby shoppers can find you by distance. Your area and pin are remembered for your next item.'
        )}
      </p>
    </div>
  );
};
