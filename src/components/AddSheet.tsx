import React, { useRef } from 'react';
import { Camera, QrCode, Shirt, X } from 'lucide-react';

interface Props {
  onClose: () => void;
  onAddToCloset: () => void;
  /** A photo taken at a boutique window or of a piece you want to see on you. */
  onCameraPhoto: (file: File) => void;
  onScanQr: () => void;
}

export const AddSheet: React.FC<Props> = ({ onClose, onAddToCloset, onCameraPhoto, onScanQr }) => {
  const cam = useRef<HTMLInputElement>(null);
  const Row = ({ Icon, title, sub, go }: { Icon: React.ElementType; title: string; sub: string; go: () => void }) => (
    <button onClick={go} className="w-full flex items-center gap-3 p-3 rounded-2xl bg-[#f4f2ee] text-left active:scale-[0.99] transition">
      <span className="w-11 h-11 rounded-full bg-black text-white flex items-center justify-center shrink-0"><Icon className="w-5 h-5" /></span>
      <span>
        <span className="block text-sm font-semibold text-zinc-900">{title}</span>
        <span className="block text-xs text-zinc-500">{sub}</span>
      </span>
    </button>
  );
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40" onClick={onClose}>
      <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-4 space-y-2.5" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-1 pb-1">
          <h2 className="text-base font-semibold">Add or try on</h2>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-full bg-zinc-100"><X className="w-4 h-4" /></button>
        </div>
        <Row Icon={Shirt} title="Add to my closet" sub="Photo of a piece you own" go={onAddToCloset} />
        <Row Icon={Camera} title="Try on with camera" sub="Snap a piece, like a boutique window" go={() => cam.current?.click()} />
        <Row Icon={QrCode} title="Scan a boutique QR" sub="Open that shop's pieces that fit you" go={onScanQr} />
        <input
          ref={cam}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onCameraPhoto(f); }}
        />
      </div>
    </div>
  );
};
