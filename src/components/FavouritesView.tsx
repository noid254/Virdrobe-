import React, { useState } from 'react';
import { Heart, Trash2 } from 'lucide-react';
import { FavPiece, SavedLook } from '../types/account';

interface Props {
  favs: FavPiece[];
  looks: SavedLook[];
  onTryOn: (fav: FavPiece) => void;
  onRemove: (id: string) => void;
  onOpenLook: (look: SavedLook) => void;
  onDeleteLook: (id: string) => void;
  onDiscover: () => void;
}

export const FavouritesView: React.FC<Props> = ({ favs, looks, onTryOn, onRemove, onOpenLook, onDeleteLook, onDiscover }) => {
  const [tab, setTab] = useState<'pieces' | 'looks'>('pieces');
  return (
    <div className="max-w-3xl mx-auto px-4 py-5">
      <h2 className="text-xl font-serif-editorial mb-3">Favourites</h2>
      <div className="inline-flex p-1 rounded-full bg-white border border-black/5 text-xs mb-4">
        {(['pieces', 'looks'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-4 py-1.5 rounded-full font-semibold capitalize ${tab === t ? 'bg-black text-white' : 'text-zinc-500'}`}>
            {t} ({t === 'pieces' ? favs.length : looks.length})
          </button>
        ))}
      </div>

      {tab === 'pieces' && (favs.length === 0 ? (
        <div className="text-center py-14 text-sm text-zinc-500">
          <Heart className="w-8 h-8 mx-auto mb-2 text-zinc-300" />
          <p>Tap the heart on anything in Discover to keep it here.</p>
          <button onClick={onDiscover} className="mt-3 px-5 py-2 rounded-full bg-black text-white text-xs font-semibold">Go to Discover</button>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {favs.map((f) => (
            <div key={f.id} className="rounded-2xl bg-white border border-black/5 overflow-hidden">
              <div className="aspect-[3/4] bg-zinc-100">{f.imageUrl && <img src={f.imageUrl} alt={f.title} className="w-full h-full object-cover" loading="lazy" />}</div>
              <div className="p-2.5">
                <p className="text-xs font-semibold truncate">{f.title}</p>
                <p className="text-[11px] text-zinc-500 truncate">{f.sellerName}</p>
                <div className="flex gap-1.5 mt-2">
                  <button onClick={() => onTryOn(f)} className="flex-1 py-1.5 rounded-full bg-black text-white text-[11px] font-semibold">Try on me</button>
                  <button onClick={() => onRemove(f.id)} aria-label="Remove" className="p-1.5 rounded-full bg-zinc-100"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ))}

      {tab === 'looks' && (looks.length === 0 ? (
        <p className="text-center py-14 text-sm text-zinc-500">Looks you save from Home or Match show up here.</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          {looks.map((l) => (
            <div key={l.id} className="rounded-2xl bg-white border border-black/5 overflow-hidden">
              <button onClick={() => onOpenLook(l)} className="block w-full text-left">
                <div className="aspect-[3/4] bg-zinc-100">{l.renderUrl && <img src={l.renderUrl} alt={l.name} className="w-full h-full object-cover" loading="lazy" />}</div>
                <p className="p-2.5 pb-1 text-xs font-semibold truncate">{l.name}</p>
              </button>
              <div className="px-2.5 pb-2.5"><button onClick={() => onDeleteLook(l.id)} className="text-[11px] text-zinc-500 underline">Remove</button></div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
};
