import React, { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2, RotateCw, Trash2, X } from 'lucide-react';
import { photoToDataUrl, rotateDataUrl } from '../lib/image';
import { QuickSizes } from './QuickSizes';
import { SizeInput } from '../lib/sizes';

interface Props {
  photoUrl: string;
  sizes: Partial<SizeInput>;
  onSavePhoto: (photoUrl: string) => Promise<void>;
  onSaveSizes: (s: SizeInput) => Promise<void>;
  onClose: () => void;
}

/** Edit your AI twin: swap, turn or delete the photo, and change your sizes. The photo is private to you. */
export const TwinEditor: React.FC<Props> = ({ photoUrl, sizes, onSavePhoto, onSaveSizes, onClose }) => {
  const [photo, setPhoto] = useState(photoUrl);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const changed = photo !== photoUrl;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (e: any) { setError(e.message || 'Something went wrong. Try again.'); } finally { setBusy(false); }
  };
  const pick = (f?: File | null) => f && run(async () => setPhoto(await photoToDataUrl(f, 1536, 0.9, { person: true })));

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md bg-[#f4f2ee] rounded-t-3xl sm:rounded-3xl p-5 max-h-[94dvh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3">
          <h3 className="text-lg font-serif-editorial">Edit my twin</h3>
          <button onClick={onClose} aria-label="Close" className="p-2 -mr-2"><X className="w-5 h-5" /></button>
        </div>

        <div className="mx-auto w-40 aspect-[3/4] rounded-2xl overflow-hidden bg-white border border-black/10 flex items-center justify-center text-xs text-zinc-500">
          {photo ? <img src={photo} alt="Your twin" className="w-full h-full object-cover object-top" /> : 'No photo'}
        </div>
        <p className="mt-2 text-center text-[11px] text-zinc-500">Stand straight, face the camera, arms relaxed at your sides, whole body from head to shoes, plain wall behind you, good light. Fill the frame: no props, no leaning. Only you can see this photo.</p>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button disabled={busy} onClick={() => cam.current?.click()} className="py-2.5 rounded-xl bg-black text-white text-xs font-semibold flex items-center justify-center gap-1.5"><Camera className="w-4 h-4" /> Take photo</button>
          <button disabled={busy} onClick={() => gal.current?.click()} className="py-2.5 rounded-xl bg-white border border-black/10 text-xs font-semibold flex items-center justify-center gap-1.5"><ImagePlus className="w-4 h-4" /> From gallery</button>
          <button disabled={busy || !photo} onClick={() => run(async () => setPhoto(await rotateDataUrl(photo, 90)))} className="py-2.5 rounded-xl bg-white border border-black/10 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"><RotateCw className="w-4 h-4" /> Rotate</button>
          <button disabled={busy || !photo} onClick={() => { if (window.confirm('Delete your twin photo? You can add a new one any time.')) setPhoto(''); }} className="py-2.5 rounded-xl bg-white border border-black/10 text-xs font-semibold flex items-center justify-center gap-1.5 disabled:opacity-40"><Trash2 className="w-4 h-4" /> Delete photo</button>
        </div>
        <input ref={cam} type="file" accept="image/*" capture="user" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />
        <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ''; }} />

        {changed && (
          <button disabled={busy} onClick={() => run(async () => { await onSavePhoto(photo); })} className="mt-3 w-full py-3 rounded-full bg-[#b8895c] text-white text-sm font-semibold flex items-center justify-center gap-2">
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {photo ? 'Save new photo' : 'Delete photo'}
          </button>
        )}
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}

        <div className="mt-5 -mx-4">
          <QuickSizes title="My sizes" initial={sizes} submitLabel="Save sizes" busy={busy} onSubmit={(s) => run(async () => { await onSaveSizes(s); })} />
        </div>
      </div>
    </div>
  );
};
