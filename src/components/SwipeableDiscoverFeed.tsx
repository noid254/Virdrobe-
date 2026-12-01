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

      // 6. Distance
      if (garment.sellerLocation.distanceMiles > filters.maxDistance) {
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
  }, [covers, userProfile, filters, hasSizes]);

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
    <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 py-4">
      {/* 1. Pinterest Search & Global Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-4">
        {/* Search Input Bar (Pinterest Rounded Pill Style) */}
        <div className="relative flex-1">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-500">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={filters.searchQuery}
            onChange={(e) => setFilters((prev) => ({ ...prev, searchQuery: e.target.value }))}
            placeholder="Search clothes, brands, styles"
            className="w-full pl-10 pr-10 py-2.5 rounded-full bg-white/90 border border-black/5 hover:border-zinc-300 focus:border-[#b8895c] text-xs text-zinc-900 placeholder-zinc-400 shadow-inner focus:outline-none transition"
          />
          {filters.searchQuery && (
            <button
              onClick={() => setFilters((prev) => ({ ...prev, searchQuery: '' }))}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-zinc-500 hover:text-zinc-900"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* Advanced Filter Modal Button with Count Badge */}
          <button
            onClick={() => setIsFilterDrawerOpen(true)}
            className={`px-4 py-2.5 rounded-full text-xs font-semibold flex items-center gap-2 transition border ${
              activeFilterCount > 0
                ? 'bg-[#b8895c]/20 text-[#8a6038] border-[#b8895c] shadow-md shadow-[#b8895c]/20'
                : 'bg-white border-black/5 text-zinc-700 hover:text-zinc-900 hover:border-black/10'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8a6038]" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-[#b8895c] text-white text-[10px] font-bold flex items-center justify-center">
                {activeFilterCount}
              </span>
            )}
          </button>

          {/* Trends Visualizer Toggle */}
          <button
            onClick={() => setShowTrendsChart((prev) => !prev)}
            className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 transition border ${
              showTrendsChart
                ? 'bg-[#b8895c]/20 text-[#8a6038] border-[#b8895c]/50 shadow-md shadow-[#b8895c]/10'
                : 'bg-white border-black/5 text-zinc-500 hover:text-zinc-900 hover:border-black/10'
            }`}
            title="Toggle Live Try-On Frequency Line Graph & Trends"
          >
            <TrendingUp className="w-3.5 h-3.5 text-[#8a6038]" />
            <span className="hidden sm:inline">Trends Chart</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#b8895c] animate-pulse" />
          </button>

          {/* Mode Switcher: Pinterest Masonry vs Single Deck */}
          <div className="flex items-center bg-white border border-black/5 rounded-full p-1 text-xs">
            <button
              onClick={() => setViewMode('pinterest_masonry')}
              className={`p-1.5 px-3 rounded-full flex items-center gap-1.5 transition ${
                viewMode === 'pinterest_masonry'
                  ? 'bg-white/20 text-zinc-900 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
              title="Pinterest Masonry Feed"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Pinterest Grid</span>
            </button>

            <button
              onClick={() => setViewMode('cover_deck')}
              className={`p-1.5 px-3 rounded-full flex items-center gap-1.5 transition ${
                viewMode === 'cover_deck'
                  ? 'bg-white/20 text-zinc-900 font-semibold'
                  : 'text-zinc-500 hover:text-zinc-900'
              }`}
              title="Editorial Cover Deck (Swipeable)"
            >
              <Layers className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Deck</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Pinterest Quick Filter Pill Chips (Horizontal Scrollable Strip) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-2 scrollbar-none mb-4">
        {[
          { label: 'All Pins', key: 'category', val: 'all' },
          { label: 'Outerwear', key: 'category', val: 'outerwear' },
          { label: 'Tops & Knits', key: 'category', val: 'tops' },
          { label: 'Trousers & Denim', key: 'category', val: 'bottoms' },
          { label: 'Evening Dresses', key: 'category', val: 'dresses' },
          { label: 'Footwear & Boots', key: 'category', val: 'shoes' },
          { label: 'Under KES 3,000', key: 'maxPrice', val: 3000 },
          { label: 'Archival Vintage', key: 'condition', val: 'vintage' },
          { label: 'Within 5 Miles', key: 'maxDistance', val: 5 },
          { label: 'Tailored Fit', key: 'fitType', val: 'tailored' },
        ].map((chip, idx) => {
          const isActive =
            chip.key === 'category'
              ? filters.category === chip.val
              : chip.key === 'maxPrice'
              ? filters.maxPrice === chip.val
              : chip.key === 'condition'
              ? filters.condition === chip.val
              : chip.key === 'maxDistance'
              ? filters.maxDistance === chip.val
              : filters.fitType === chip.val;

          return (
            <button
              key={idx}
              onClick={() => {
                setFilters((prev) => ({
                  ...prev,
                  [chip.key]: isActive ? (chip.key === 'maxPrice' ? MAX_PRICE : chip.key === 'maxDistance' ? 25 : 'all') : chip.val,
                }));
              }}
              className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition border ${
                isActive
                  ? 'bg-black text-white font-semibold border-white shadow-md'
                  : 'bg-white/80 text-zinc-700 hover:text-zinc-900 border-black/5 hover:border-black/10'
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>

      {/* 3. Streamlined Status Bar */}
      <div className="flex items-center justify-between text-xs text-zinc-500 mb-4 px-1">
        <div className="flex items-center gap-2">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span className="text-zinc-700 font-medium">
            {hasSizes
              ? `${filteredCovers.length} pieces that fit ${userProfile.name.split(' ')[0] || 'you'} right now`
              : `${filteredCovers.length} unisex pieces in many sizes`}
          </span>
          {filteredOutCount > 0 && (
            <span className="text-[11px] text-zinc-500 font-mono">
              ({filteredOutCount} non-fitting hidden)
            </span>
          )}
        </div>

        <button
          onClick={hasSizes ? onOpenCalibration : () => setAskSizes(true)}
          className="text-[11px] font-mono text-zinc-500 hover:text-zinc-900 underline underline-offset-2"
        >
          {hasSizes ? 'Edit size' : 'Add my sizes'}
        </button>
      </div>

      {/* 3.5. 'Trends' Section: Data visualization chart showing try-on frequency over time */}
      {showTrendsChart && (
        <TrendingStylesChart
          onSelectTrendCategory={(category) => {
            setFilters((prev) => ({
              ...prev,
              category,
            }));
          }}
          onSelectSearchQuery={(query) => {
            setFilters((prev) => ({
              ...prev,
              searchQuery: query,
            }));
          }}
        />
      )}

      {/* 4. MAIN FEED DISPLAY: PINTEREST MASONRY vs SINGLE DECK */}
      {filteredCovers.length === 0 ? (
        <div className="text-center py-20 bg-white0 rounded-3xl border border-black/5 p-8">
          <Sparkles className="w-12 h-12 text-[#8a6038] mx-auto mb-3" />
          <h3 className="text-xl font-serif-editorial text-zinc-900">
            Nothing here yet
          </h3>
          <p className="text-xs text-zinc-500 max-w-md mx-auto mt-1 mb-5">
            Nothing matches. Try relaxing the search keywords or broadening the price/distance filters.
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
            className="px-5 py-2.5 rounded-full bg-black text-white text-xs font-semibold hover:bg-zinc-200 transition"
          >
            Reset Filters
          </button>
        </div>
      ) : viewMode === 'pinterest_masonry' ? (
        /* PINTEREST MASONRY MULTI-COLUMN FEED */
        <div className="columns-2 md:columns-3 lg:columns-4 gap-3 sm:gap-4 space-y-3 sm:space-y-4">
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
      />
    </div>
  );
};
