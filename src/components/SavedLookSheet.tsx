import React from 'react';
import { SavedLook } from '../types/account';
import { Trash2, X } from 'lucide-react';
import { money } from '../lib/api';

export const SavedLookSheet: React.FC<{ look: SavedLook | null; onClose: () => void; onDelete: (id: string) => void }> = ({ look, onClose, onDelete }) => {
  if (!look) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md bg-[#f4f2ee] border border-black/10 rounded-t-3xl sm:rounded-3xl p-4 max-h-[92dvh] overflow-y-auto">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg text-zinc-900 font-serif-editorial">{look.name}</h3>
            <p className="text-[11px] text-zinc-500">{look.occasion ? `${look.occasion} · ` : ''}{new Date(look.createdAt).toLocaleDateString()}</p>
          </div>
          <button onClick={onClose} aria-label="Close" className="p-1.5 text-zinc-500"><X className="w-5 h-5" /></button>
        </div>
        {look.renderUrl && <img src={look.renderUrl} alt="AI preview" className="mt-3 w-full rounded-2xl" />}
        <ul className="mt-3 space-y-2">
          {look.items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-2xl bg-white border border-black/5 p-2">
              {i.imageUrl ? <img src={i.imageUrl} alt="" className="w-12 h-12 rounded-xl object-cover bg-white" /> : <div className="w-12 h-12 rounded-xl bg-zinc-200" />}
              <div className="min-w-0 flex-1">
                <p className="text-sm text-zinc-900 truncate">{i.title}</p>
                <p className="text-[11px] text-zinc-500">{i.owned ? 'In your closet' : `Shop piece · ${money(i.price)}`}</p>
              </div>
            </li>
          ))}
        </ul>
        <button onClick={() => onDelete(look.id)} className="mt-4 w-full py-3 rounded-full bg-white border border-black/10 text-[#8a6038] text-sm font-semibold flex items-center justify-center gap-2">
          <Trash2 className="w-4 h-4" /> Delete look
        </button>
      </div>
    </div>
  );
};
