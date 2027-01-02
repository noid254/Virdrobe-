import React, { useState } from 'react';
import { Ruler } from 'lucide-react';
import { SIZES, SizeInput, SizeLabel, Gender } from '../lib/sizes';

interface Props {
  onSubmit: (s: SizeInput) => void | Promise<void>;
  title?: string;
  busy?: boolean;
  initial?: Partial<SizeInput>;
  submitLabel?: string;
}

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div>
    <p className="text-[11px] font-mono uppercase tracking-wider text-zinc-500 mb-1.5">{label}</p>
    <div className="flex flex-wrap gap-1.5">{children}</div>
  </div>
);

const Pill: React.FC<{ on: boolean; onClick: () => void; children: React.ReactNode }> = ({ on, onClick, children }) => (
  <button
    type="button"
    onClick={onClick}
    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
      on ? 'bg-fiti-ink text-white border-black' : 'bg-white text-zinc-700 border-black/10'
    }`}
  >
    {children}
  </button>
);

/** The ten-second gate to the feed: Fiti only shows what fits, so it needs your sizes first. */
export const QuickSizes: React.FC<Props> = ({ onSubmit, title = 'Tell us your size to see what fits you', busy, initial, submitLabel }) => {
  const [gender, setGender] = useState<Gender>(initial?.gender || 'women');
  const [top, setTop] = useState<SizeLabel>(initial?.topSize || 'M');
  const [bottom, setBottom] = useState<SizeLabel>(initial?.bottomSize || 'M');
  const [height, setHeight] = useState(String(initial?.heightCm || 165));

  return (
    <div className="max-w-md mx-auto my-6 mx-4 p-5 rounded-3xl bg-white border border-black/5 shadow-sm space-y-4">
      <div className="flex items-center gap-2">
        <Ruler className="w-5 h-5 text-fiti-acc" />
        <h2 className="text-lg font-serif-editorial">{title}</h2>
      </div>
      <p className="text-xs text-zinc-500">
        Fiti never shows a shoe, top or dress that will not fit you. Pick your usual sizes; you can fine-tune them later.
      </p>
      <Row label="I shop for">
        <Pill on={gender === 'women'} onClick={() => setGender('women')}>Women</Pill>
        <Pill on={gender === 'men'} onClick={() => setGender('men')}>Men</Pill>
      </Row>
      <Row label="Top size">{SIZES.map((s) => <Pill key={s} on={top === s} onClick={() => setTop(s)}>{s}</Pill>)}</Row>
      <Row label="Bottom size">{SIZES.map((s) => <Pill key={s} on={bottom === s} onClick={() => setBottom(s)}>{s}</Pill>)}</Row>
      <Row label="Height (cm)">
        <input
          inputMode="numeric"
          value={height}
          onChange={(e) => setHeight(e.target.value.replace(/\D/g, '').slice(0, 3))}
          className="w-24 px-3 py-1.5 rounded-xl border border-black/10 bg-white text-sm"
        />
      </Row>
      <button
        disabled={busy}
        onClick={() => onSubmit({ gender, heightCm: Number(height) || 165, topSize: top, bottomSize: bottom })}
        className="w-full py-3 rounded-full bg-fiti-ink text-white text-sm font-semibold disabled:opacity-50"
      >
        {busy ? 'Saving…' : submitLabel || 'Show what fits me'}
      </button>
    </div>
  );
};
