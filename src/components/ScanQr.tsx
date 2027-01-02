import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface Props {
  onClose: () => void;
  /** Called with the text of the code, or a pasted link. */
  onResult: (text: string) => void;
}

/** Camera QR reader using the browser's BarcodeDetector (Chrome/Android). Everyone else can paste the link. */
export const ScanQr: React.FC<Props> = ({ onClose, onResult }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [supported] = useState(() => typeof window !== 'undefined' && 'BarcodeDetector' in window);
  const [err, setErr] = useState('');
  const [link, setLink] = useState('');

  useEffect(() => {
    if (!supported) return;
    let stream: MediaStream | undefined;
    let stop = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (!video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const det = new (window as any).BarcodeDetector({ formats: ['qr_code'] });
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const codes = await det.detect(video.current);
            if (codes[0]?.rawValue) { onResult(codes[0].rawValue); return; }
          } catch { /* keep scanning */ }
          setTimeout(tick, 250);
        };
        tick();
      } catch {
        setErr('Camera is not available. Paste the shop link below instead.');
      }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [supported]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-sm bg-white rounded-3xl p-4 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Scan a boutique QR</h2>
          <button onClick={onClose} aria-label="Close" className="p-1.5 rounded-full bg-zinc-100"><X className="w-4 h-4" /></button>
        </div>
        {supported && !err && <video ref={video} playsInline muted className="w-full aspect-square object-cover rounded-2xl bg-black" />}
        {(!supported || err) && <p className="text-xs text-zinc-500">{err || 'This browser cannot scan codes. Open your phone camera on the QR, or paste the link here.'}</p>}
        <form onSubmit={(e) => { e.preventDefault(); if (link.trim()) onResult(link.trim()); }} className="flex gap-2">
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste shop link" className="flex-1 px-3 py-2 rounded-xl border border-black/10 text-sm" />
          <button className="px-4 rounded-xl bg-fiti-ink text-white text-xs font-semibold">Open</button>
        </form>
      </div>
    </div>
  );
};
