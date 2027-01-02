import React, { useState } from 'react';
import { Garment, DigitalTwin, UserFitProfile } from '../types/schema';
import { money } from '../lib/api';
import {
  Tag,
  ArrowRightLeft,
  DollarSign,
  Plus,
  Shirt,
  CheckCircle2,
  Trash2,
  Share2,
  AlertCircle,
  HelpCircle,
  Layers,
  Sparkle,
} from 'lucide-react';

interface Props {
  closetGarments: Garment[];
  digitalTwin: DigitalTwin;
  userProfile: UserFitProfile;
  onUpdateOutfit: (newOutfit: DigitalTwin['activeOutfit']) => void;
  onMoveToResale: (garment: Garment) => void;
  onAddNewGarment: () => void;
  onEditGarment?: (garment: Garment) => void;
}

export const MyVirdrobeCloset: React.FC<Props> = ({
  closetGarments,
  digitalTwin,
  userProfile,
  onUpdateOutfit,
  onMoveToResale,
  onAddNewGarment,
  onEditGarment,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [resaleSuccessToast, setResaleSuccessToast] = useState<string | null>(null);

  // Active outfit state
  const activeOutfit = digitalTwin.activeOutfit;

  const filteredGarments = closetGarments.filter((g) => {
    if (selectedCategory === 'all') return true;
    return g.category === selectedCategory;
  });

  const isGarmentActiveOnTwin = (garment: Garment) => {
    return (
      activeOutfit.topId === garment.id ||
      activeOutfit.bottomId === garment.id ||
      activeOutfit.outerwearId === garment.id ||
      activeOutfit.shoesId === garment.id ||
      activeOutfit.dressId === garment.id
    );
  };

  const handleToggleGarmentOnTwin = (garment: Garment) => {
    const nextOutfit = { ...activeOutfit };
    const isActive = isGarmentActiveOnTwin(garment);

    if (garment.category === 'tops') {
      nextOutfit.topId = isActive ? undefined : garment.id;
      if (!isActive) nextOutfit.dressId = undefined; // replace dress
    } else if (garment.category === 'bottoms') {
      nextOutfit.bottomId = isActive ? undefined : garment.id;
      if (!isActive) nextOutfit.dressId = undefined;
    } else if (garment.category === 'outerwear') {
      nextOutfit.outerwearId = isActive ? undefined : garment.id;
    } else if (garment.category === 'shoes') {
      nextOutfit.shoesId = isActive ? undefined : garment.id;
    } else if (garment.category === 'dresses') {
      if (isActive) {
        nextOutfit.dressId = undefined;
      } else {
        nextOutfit.dressId = garment.id;
        nextOutfit.topId = undefined;
        nextOutfit.bottomId = undefined;
      }
    }

    onUpdateOutfit(nextOutfit);
  };

  const handleResaleClick = (garment: Garment) => {
    onMoveToResale(garment);
  };

  // Find active items for display
  const activeItems = closetGarments.filter((g) => isGarmentActiveOnTwin(g));
  const totalClosetValue = closetGarments.reduce((acc, g) => acc + g.price, 0);

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-[max(16px,3vw)] pt-6 sm:pt-10 pb-6">
      {/* Toast Notification */}
      {resaleSuccessToast && (
        <div className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] sm:bottom-7 left-1/2 -translate-x-1/2 w-[min(92vw,26rem)] z-50 bg-fiti-ink text-white px-4 py-3 rounded-[22px] shadow-xl flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          <span>{resaleSuccessToast}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="font-serif-editorial text-[36px] sm:text-[52px] leading-[1.05] text-fiti-ink">Your closet</h1>
          <p className="mt-2 text-[15px] text-fiti-mute max-w-xl">
            Tap a piece to put it on your twin and build an outfit. Pieces that no longer fit can be listed for resale.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <span className="text-[13px] text-fiti-mute block">
              Closet value
            </span>
            <span className="text-[22px] font-serif-editorial text-fiti-ink">
              {money(totalClosetValue)}
            </span>
          </div>

          <button
            onClick={onAddNewGarment}
            className="h-11 px-5 rounded-full bg-fiti-ink text-white text-sm font-semibold transition flex items-center gap-2"
          >
            <Plus className="w-4 h-4" />
            <span>Add a piece</span>
          </button>
        </div>
      </div>

      {/* Split Screen Layout: Left = Digital Twin Mannequin / Avatar, Right = Luxury Closet Rack */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Digital Twin Standing View (4 cols on large screen) */}
        <div className="lg:col-span-5 bg-fiti-surf rounded-[18px] p-4 sm:p-5 relative overflow-hidden">
          {/* Subtle Studio Spotlight Glow */}
          
          {/* Mannequin / Twin Photo Container */}
          <div className="relative aspect-[3/4.5] w-full rounded-[14px] overflow-hidden bg-white group">
            <img
              src={digitalTwin.photoUrl}
              alt={userProfile.name}
              className="w-full h-full object-cover object-top filter brightness-95 contrast-105"
            />

            {/* Live Stylist Indicator */}
            <div className="absolute top-3 left-3 z-10 flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/90 backdrop-blur-md text-[12px] text-fiti-ink">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>{userProfile.name}’s twin</span>
            </div>

            {/* Proportion Badge */}
            <div className="absolute top-3 right-3 z-10 px-2.5 py-1 rounded-full bg-white/90 backdrop-blur-md text-[12px] tabular-nums text-fiti-ink">
              {userProfile.chestInches}"B • {userProfile.waistInches}"W • {userProfile.hipsInches}"H
            </div>

            {/* Interactive Outfit Overlays: Floating active item pills */}
            <div className="absolute bottom-4 inset-x-4 z-10 space-y-1.5">
              <div className="bg-white/95 backdrop-blur-md rounded-[14px] p-3 shadow-lg">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10px] font-mono uppercase tracking-widest text-zinc-500 flex items-center gap-1">
                    <Layers className="w-3 h-3 text-fiti-acc" />
                    Current Ensemble ({activeItems.length} Pieces)
                  </span>
                  <span className="text-[10px] font-mono text-zinc-500">
                    {userProfile.fitPreference.toUpperCase()} FIT
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {activeItems.length === 0 ? (
                    <span className="text-xs text-zinc-500 italic">
                      Tap any garments on the rack to dress your twin
                    </span>
                  ) : (
                    activeItems.map((item) => (
                      <span
                        key={item.id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 border border-black/10 text-[11px] text-zinc-700"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-fiti-acc" />
                        <strong className="text-zinc-900">{item.brand}:</strong> {item.title}
                      </span>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Quick Fit Summary */}
          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="p-2.5 bg-zinc-100 border border-black/5 rounded-xl">
              <span className="text-[10px] text-zinc-500 font-mono uppercase block">Body Shape</span>
              <span className="font-semibold text-zinc-900 capitalize">{digitalTwin.bodyType}</span>
            </div>
            <div className="p-2.5 bg-zinc-100 border border-black/5 rounded-xl">
              <span className="text-[10px] text-zinc-500 font-mono uppercase block">Total Items</span>
              <span className="font-semibold text-zinc-900">{closetGarments.length}</span>
            </div>
            <div className="p-2.5 bg-zinc-100 border border-black/5 rounded-xl">
              <span className="text-[10px] text-zinc-500 font-mono uppercase block">Thrift Ready</span>
              <span className="font-semibold text-fiti-acc">
                {closetGarments.filter((g) => g.resaleStatus === 'listed').length} listed
              </span>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: The Wardrobe Rack (7 cols on large screen) */}
        <div className="lg:col-span-7">
          {/* Metallic Closet Rail Visual Top */}

          {/* Closet Category Filter Pills */}
          <div className="flex items-center gap-1.5 mb-5 overflow-x-auto pb-1 scrollbar-none">
            {[
              { id: 'all', label: 'All Rail' },
              { id: 'tops', label: 'Tops' },
              { id: 'bottoms', label: 'Bottoms' },
              { id: 'outerwear', label: 'Outerwear' },
              { id: 'dresses', label: 'Dresses' },
              { id: 'shoes', label: 'Shoes' },
            ].map((cat) => (
              <button
                key={cat.id}
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  selectedCategory === cat.id
                    ? 'bg-fiti-acc/20 text-fiti-acc border border-fiti-acc/50 font-semibold'
                    : 'bg-white text-zinc-500 hover:text-zinc-900 border border-black/5'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Garment Cards Grid on the Virtual Rack */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {filteredGarments.map((garment) => {
              const isActive = isGarmentActiveOnTwin(garment);
              const isListed = garment.resaleStatus === 'listed';

              return (
                <div
                  key={garment.id}
                  className={`relative rounded-2xl overflow-hidden border transition-all duration-200 p-3.5 flex flex-col justify-between ${
                    isActive
                      ? 'bg-fiti-tint border-fiti-acc/40 ring-1 ring-fiti-acc/30'
                      : 'bg-white hover:bg-fiti-surf border-fiti-line'
                  }`}
                >
                  {/* Top Thumbnail & Status */}
                  <div className="flex gap-3">
                    <div
                      onClick={() => handleToggleGarmentOnTwin(garment)}
                      className="relative w-20 h-24 rounded-xl overflow-hidden bg-white shrink-0 cursor-pointer group/thumb border border-black/5"
                    >
                      <img
                        src={garment.imageUrl}
                        alt={garment.title}
                        className="w-full h-full object-cover group-hover/thumb:scale-105 transition duration-300"
                      />
                      {isActive && (
                        <div className="absolute inset-0 bg-fiti-acc/20 flex items-center justify-center">
                          <CheckCircle2 className="w-6 h-6 text-zinc-900 drop-shadow" />
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-mono uppercase tracking-wider text-fiti-acc font-semibold truncate">
                          {garment.brand}
                        </span>
                        {isListed ? (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-fiti-acc/20 text-fiti-acc border border-fiti-acc/30">
                            LISTED FOR RESALE
                          </span>
                        ) : (
                          <span className="text-[10px] font-mono text-zinc-500">
                            {garment.measurements.labelSize}
                          </span>
                        )}
                      </div>

                      <h4
                        onClick={() => handleToggleGarmentOnTwin(garment)}
                        className="text-xs font-semibold text-zinc-900 truncate cursor-pointer hover:text-fiti-acc mt-0.5"
                      >
                        {garment.title}
                      </h4>

                      <p className="text-[11px] text-zinc-500 mt-0.5 line-clamp-1">
                        {garment.fabric}
                      </p>

                      <div className="flex items-center gap-2 mt-2">
                        <span className="text-xs font-bold text-zinc-900">
                          {money(garment.price)}
                        </span>
                        <span className="text-[10px] text-zinc-500 font-mono">
                          (Orig {money(garment.originalRetailPrice)})
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Bottom Action Triggers */}
                  <div className="mt-3 pt-3 border-t border-black/5 flex items-center justify-between gap-2">
                    {onEditGarment && (
                      <button onClick={() => onEditGarment(garment)} className="py-1.5 px-3 rounded-lg text-xs font-medium bg-white border border-black/10 text-zinc-700">
                        Edit
                      </button>
                    )}
                    {/* Wear on Twin Toggle */}
                    <button
                      onClick={() => handleToggleGarmentOnTwin(garment)}
                      className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-medium transition flex items-center justify-center gap-1.5 ${
                        isActive
                          ? 'bg-fiti-acc text-white'
                          : 'bg-fiti-surf hover:bg-fiti-line text-fiti-ink'
                      }`}
                    >
                      <Shirt className="w-3.5 h-3.5" />
                      <span>{isActive ? 'On your twin' : 'Put on twin'}</span>
                    </button>

                    {/* "No Longer Fits" Resale Trigger */}
                    <button
                      onClick={() => handleResaleClick(garment)}
                      className="px-2.5 py-1.5 rounded-lg bg-fiti-acc/15 hover:bg-fiti-acc/25 border border-fiti-acc/30 text-fiti-acc text-[11px] font-medium transition flex items-center gap-1 shrink-0"
                      title="Move outgrown item to your resale storefront"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                      <span>No longer fits</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
