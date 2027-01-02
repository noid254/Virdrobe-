import React, { useState, useMemo } from 'react';
import { MagazineCover, UserFitProfile } from '../types/schema';
import { PinterestPinCard } from './PinterestPinCard';
import { MagazineCoverCard } from './MagazineCoverCard';
import { PinDetailModal } from './PinDetailModal';
import { PinterestFiltersDrawer, FilterState } from './PinterestFiltersDrawer';
import { TrendingStylesChart } from './TrendingStylesChart';
import { QuickSizes } from './QuickSizes';
import { SizeInput } from '../lib/sizes';
import { evaluateGarmentFit } from '../data/mockDatabase';
import { distanceTo, useMyPosition } from '../lib/geo';
import {
  Search,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Layers,
  LayoutGrid,
  CheckCircle,
  EyeOff,
  X,
  Ruler,
  TrendingUp,
  Flame,
} from 'lucide-react';

/** Price ceiling in KES: the top of the slider means no limit. */
const MAX_PRICE = 100000;

interface Props {
  covers: MagazineCover[];
  userProfile: UserFitProfile;
  onTryOn: (cover: MagazineCover) => void;
  onShareAffiliate: (cover: MagazineCover) => void;
  onBuy?: (cover: MagazineCover) => void;
  onOpenCalibration: () => void;
  triedOnGarmentIds: string[];
  /** Without sizes the feed shows a size picker instead: Fiti only ever shows what fits. */
  hasSizes: boolean;
  onSizes: (s: SizeInput) => void | Promise<void>;
  isFav?: (cover: MagazineCover) => boolean;
  onToggleFav?: (cover: MagazineCover) => void;
}

export const SwipeableDiscoverFeed: React.FC<Props> = ({
  covers,
  userProfile,
  onTryOn,
  onShareAffiliate,
  onBuy,
  onOpenCalibration,
  triedOnGarmentIds,
  hasSizes,
  onSizes,
  isFav,
  onToggleFav,
}) => {
  // View mode: Pinterest Masonry Grid (default) or Editorial Single Cover Deck
  const [viewMode, setViewMode] = useState<'pinterest_masonry' | 'cover_deck'>('pinterest_masonry');
  const [deckIndex, setDeckIndex] = useState(0);
  const [selectedDetailCover, setSelectedDetailCover] = useState<MagazineCover | null>(null);
  const [isFilterDrawerOpen, setIsFilterDrawerOpen] = useState(false);
  const [askSizes, setAskSizes] = useState(false);
  const [showTrendsChart, setShowTrendsChart] = useState(() => false);
  const { pos: myPos, locate, error: locateError } = useMyPosition();

  // Multi-Filter State
  const [filters, setFilters] = useState<FilterState>({
    searchQuery: '',
    category: 'all',
    maxPrice: MAX_PRICE,
    condition: 'all',
    fitType: 'all',
    maxDistance: userProfile.radiusMiles || 25,
    selectedBoutique: 'all',
    selectedColor: 'all',
    onlyStrictFit: true,
  });

  // Trending Search Suggestions
  const TRENDING_SEARCHES = ['Trench', 'Totême', 'Helmut Lang', 'Cashmere', 'Silk Gown', 'SoHo', 'Margiela'];

  // Advanced Multi-Attribute Filtering Engine with Zero-Miss Tolerance
  const { filteredCovers, filteredOutCount, filterReasons } = useMemo(() => {
    let outCount = 0;
    const reasons: string[] = [];

    const result = covers.filter((cover) => {
      const garment = cover.garment;

      // 1. Search Query
      if (filters.searchQuery.trim()) {
        const q = filters.searchQuery.toLowerCase();
        const matchesQuery =
          cover.headline.toLowerCase().includes(q) ||
          garment.brand.toLowerCase().includes(q) ||
          garment.title.toLowerCase().includes(q) ||
          garment.fabric.toLowerCase().includes(q) ||
          garment.color.toLowerCase().includes(q) ||
          cover.sellerName.toLowerCase().includes(q) ||
          garment.tags.some((t) => t.toLowerCase().includes(q));

        if (!matchesQuery) return false;
      }

      // 2. Category
      if (filters.category !== 'all' && garment.category !== filters.category) {
        return false;
      }

      // 3. Price Ceiling
      if (garment.price > filters.maxPrice) {
        return false;
      }

      // 4. Condition
      if (filters.condition !== 'all' && garment.condition !== filters.condition) {
        return false;
      }

      // 5. Fit Type
      if (filters.fitType !== 'all' && garment.fitType !== filters.fitType) {
        return false;
      }

      // 6. Distance (real when the shop saved its position and you shared yours; unknown distances are kept)
      const miles = distanceTo(garment, myPos);
      if (miles != null && miles > filters.maxDistance) {
        outCount++;
        return false;
      }

      // 7. Boutique Atelier
      if (filters.selectedBoutique !== 'all' && cover.sellerId !== filters.selectedBoutique) {
        return false;
      }

      // 8. Strict Anatomical Fit Rule (Enforces zero-miss and in-stock check)
      if (!hasSizes) {
        // No sizes yet: only pieces sold in many sizes for everyone (hoodies, tees, scarves).
        if (!(garment.unisex && garment.sizeRun?.length)) return false;
      } else {
        // Core rule: never show what does not fit.
        const fit = evaluateGarmentFit(userProfile, garment);
        if (!fit.isMatch) {
          outCount++;
          if (fit.failReason) reasons.push(fit.failReason);
          return false;
        }
      }

      return true;
    });

    return {
      filteredCovers: result,
      filteredOutCount: outCount,
      filterReasons: reasons,
    };
  }, [covers, userProfile, filters, hasSizes, myPos]);

  // Active filter count (excluding defaults)
  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.category !== 'all') count++;
    if (filters.maxPrice < MAX_PRICE) count++;
    if (filters.condition !== 'all') count++;
    if (filters.fitType !== 'all') count++;
    if (filters.maxDistance < 50) count++;
    if (filters.selectedBoutique !== 'all') count++;
    if (!filters.onlyStrictFit) count++;
    return count;
  }, [filters]);

  const activeCover = filteredCovers[deckIndex] || filteredCovers[0];

  const handlePrevDeck = () => {
    setDeckIndex((prev) => (prev > 0 ? prev - 1 : filteredCovers.length - 1));
  };

  const handleNextDeck = () => {
    setDeckIndex((prev) => (prev < filteredCovers.length - 1 ? prev + 1 : 0));
  };

  if (!hasSizes && (askSizes || (filteredCovers.length === 0 && !filters.searchQuery.trim()))) return <QuickSizes onSubmit={onSizes} />;

  return (
    <div className="w-full max-w-[1440px] mx-auto px-3 sm:px-[max(16px,3vw)] pt-4 sm:pt-6 pb-4">
      {/* Search (only here) + one filter icon */}
      <div className="flex items-center gap-2 mb-3 max-w-2xl">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
          <input
            type="search"
            value={filters.searchQuery}
            onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
            placeholder="Search pieces, colours, shops"
            className="w-full h-11 pl-10 pr-9 rounded-full bg-fiti-surf text-[16px] sm:text-[15px] text-fiti-ink placeholder-fiti-mute focus:outline-none focus:bg-white focus:ring-1 focus:ring-fiti-line"
          />
          {filters.searchQuery && (
            <button onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))} aria-label="Clear" className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <button onClick={() => setIsFilterDrawerOpen(true)} aria-label="Filters" className="relative w-11 h-11 rounded-full bg-fiti-surf flex items-center justify-center text-fiti-ink">
          <SlidersHorizontal className="w-4 h-4" />
          {activeFilterCount > 0 && <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-fiti-acc text-white text-[9px] font-bold flex items-center justify-center">{activeFilterCount}</span>}
        </button>
      </div>

      {/* Text tabs, Pinterest style */}
      <div className="flex items-center gap-2 overflow-x-auto scrollbar-none mb-4 -mx-3 px-3 sm:mx-0 sm:px-0 text-[14px]">
        {[
          ['all', 'All'], ['tops', 'Tops'], ['bottoms', 'Bottoms'], ['dresses', 'Dresses'], ['outerwear', 'Jackets'], ['shoes', 'Shoes'],
        ].map(([val, label]) => (
          <button
            key={val}
            onClick={() => setFilters((prev) => ({ ...prev, category: val as any }))}
            aria-pressed={filters.category === val}
            className={`h-9 px-4 rounded-full whitespace-nowrap font-medium border transition ${filters.category === val ? 'bg-fiti-ink text-white border-fiti-ink' : 'bg-white text-fiti-ink border-fiti-line hover:bg-fiti-surf'}`}
          >
            {label}
          </button>
        ))}
        {!hasSizes && (
          <button onClick={() => setAskSizes(true)} className="ml-auto h-9 px-4 whitespace-nowrap rounded-full bg-fiti-tint text-fiti-acc text-[13px] font-semibold">Add my sizes</button>
        )}
      </div>

      {filteredCovers.length === 0 ? (
        <div className="text-center py-16 bg-fiti-surf rounded-[18px] p-8">
          <Sparkles className="w-10 h-10 text-fiti-acc mx-auto mb-3" />
          <h3 className="text-[26px] font-serif-editorial text-fiti-ink">
            Nothing here yet
          </h3>
          <p className="text-[14px] text-fiti-mute max-w-md mx-auto mt-1 mb-5">
            Nothing matches yet. Try fewer search words, or widen the price and distance filters.
          </p>
          <button
            onClick={() => {
              setFilters({
                searchQuery: '',
                category: 'all',
                maxPrice: MAX_PRICE,
                condition: 'all',
                fitType: 'all',
                maxDistance: userProfile.radiusMiles || 25,
                selectedBoutique: 'all',
                selectedColor: 'all',
                onlyStrictFit: true,
              });
            }}
            className="h-11 px-5 rounded-full bg-fiti-ink text-white text-sm font-semibold"
          >
            Reset filters
          </button>
        </div>
      ) : viewMode === 'pinterest_masonry' ? (
        /* PINTEREST MASONRY MULTI-COLUMN FEED */
        <div className="columns-2 md:columns-3 lg:columns-4 2xl:columns-5 gap-3 sm:gap-4">
          {filteredCovers.map((cover) => (
            <PinterestPinCard
              key={cover.id}
              cover={cover}
              userProfile={userProfile}
              onTryOn={onTryOn}
              onShareAffiliate={onShareAffiliate}
              onOpenDetail={(c) => setSelectedDetailCover(c)}
              isTriedOn={triedOnGarmentIds.includes(cover.garmentId)}
              isFav={isFav?.(cover)}
              onToggleFav={onToggleFav}
            />
          ))}
        </div>
      ) : (
        /* EDITORIAL SINGLE DECK VIEW */
        <div className="relative flex flex-col items-center">
          <div className="relative w-full max-w-[440px] flex items-center justify-center">
            <button
              onClick={handlePrevDeck}
              className="absolute -left-4 sm:-left-14 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-black/70 hover:bg-black border border-black/10 text-white flex items-center justify-center backdrop-blur-md transition shadow-2xl hover:scale-105"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {activeCover && (
              <MagazineCoverCard
                cover={activeCover}
                userProfile={userProfile}
                onTryOn={onTryOn}
                onShareAffiliate={onShareAffiliate}
                isTriedOn={triedOnGarmentIds.includes(activeCover.garmentId)}
              />
            )}

            <button
              onClick={handleNextDeck}
              className="absolute -right-4 sm:-right-14 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-full bg-black/70 hover:bg-black border border-black/10 text-white flex items-center justify-center backdrop-blur-md transition shadow-2xl hover:scale-105"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>

          <div className="mt-5 flex items-center gap-3 text-xs font-mono text-zinc-500">
            <span>
              COVER {deckIndex + 1} OF {filteredCovers.length}
            </span>
          </div>
        </div>
      )}

      {/* Expanded Pin Detail Modal */}
      <PinDetailModal
        cover={selectedDetailCover}
        userProfile={userProfile}
        isOpen={!!selectedDetailCover}
        onClose={() => setSelectedDetailCover(null)}
        onTryOn={onTryOn}
        onShareAffiliate={onShareAffiliate}
        onBuy={onBuy}
        myPos={myPos}
        isTriedOn={selectedDetailCover ? triedOnGarmentIds.includes(selectedDetailCover.garmentId) : false}
      />

      {/* Advanced Filters Drawer */}
      <PinterestFiltersDrawer
        filters={filters}
        onChangeFilters={setFilters}
        isOpen={isFilterDrawerOpen}
        onClose={() => setIsFilterDrawerOpen(false)}
        totalMatches={filteredCovers.length}
        filteredOutCount={filteredOutCount}
        userWaist={userProfile.waistInches}
        userChest={userProfile.chestInches}
        hasMyLocation={!!myPos}
        onLocate={locate}
        locateError={locateError}
      />
    </div>
  );
};
