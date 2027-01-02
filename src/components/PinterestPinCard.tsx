import React, { useState } from 'react';
import { MagazineCover, UserFitProfile } from '../types/schema';
import { money } from '../lib/api';
import {
  Sparkles,
  Heart,
  Share2,
  Bookmark,
  Check, MoreHorizontal } from 'lucide-react';

interface Props {
  cover: MagazineCover;
  userProfile: UserFitProfile;
  onTryOn: (cover: MagazineCover) => void;
  onShareAffiliate: (cover: MagazineCover) => void;
  onOpenDetail: (cover: MagazineCover) => void;
  isTriedOn?: boolean;
  isFav?: boolean;
  onToggleFav?: (cover: MagazineCover) => void;
}

export const PinterestPinCard: React.FC<Props> = ({
  cover,
  userProfile,
  onTryOn,
  onShareAffiliate,
  onOpenDetail,
  isTriedOn = false,
  isFav,
  onToggleFav,
}) => {
  const [likedLocal, setIsLiked] = useState(false);
  const isLiked = isFav ?? likedLocal;
  const [isSaved, setIsSaved] = useState(false);
  const [likeCount, setLikeCount] = useState(cover.likes);

  const garment = cover.garment;

  // Stagger aspect ratios for organic Pinterest masonry texture
  const getAspectRatioClass = () => {
    const idNum = parseInt(cover.id.replace(/\D/g, '') || '1', 10);
    if (cover.isCreatorCover) return 'aspect-[3/4.5]';
    if (idNum % 3 === 0) return 'aspect-[3/4.3]';
    if (idNum % 3 === 1) return 'aspect-[3/3.9]';
    return 'aspect-[3/4.1]';
  };

  const handleLike = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onToggleFav) return onToggleFav(cover);
    if (isLiked) {
      setIsLiked(false);
      setLikeCount((prev) => prev - 1);
    } else {
      setIsLiked(true);
      setLikeCount((prev) => prev + 1);
    }
  };

  const handleSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsSaved(!isSaved);
  };

  return (
    <div onClick={() => onOpenDetail(cover)} className="break-inside-avoid mb-3 sm:mb-4 cursor-pointer group">
      <div className={`relative w-full ${getAspectRatioClass()} overflow-hidden rounded-[18px] bg-fiti-surf`}>
        <img src={cover.coverImageUrl} alt={cover.headline} loading="lazy" className="w-full h-full object-cover transition duration-500 group-hover:scale-[1.02]" />
        <button
          onClick={(e) => { e.stopPropagation(); onTryOn(cover); }}
          className={`absolute bottom-2.5 left-2.5 h-9 px-3.5 rounded-full text-[13px] font-semibold flex items-center gap-1.5 backdrop-blur ${isTriedOn ? 'bg-fiti-ink text-white' : 'bg-white/90 text-fiti-ink'}`}
        >
          <Sparkles className="w-3.5 h-3.5" /> {isTriedOn ? 'Wearing' : 'Try on me'}
        </button>
        {garment.sponsored && <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-white/90 text-[11px] font-medium text-fiti-mute">Sponsored</span>}
      </div>
      <div className="flex items-start gap-1 px-1 pt-2">
        <div className="flex-1 min-w-0">
          <p className="text-[14px] font-medium text-fiti-ink truncate">{garment.title}</p>
          <p className="text-[13px] text-fiti-mute truncate">
            {money(garment.price)}
            {garment.originalRetailPrice > garment.price && garment.originalRetailPrice < garment.price * 2 ? <span className="line-through ml-1">{money(garment.originalRetailPrice)}</span> : null}
            {' · '}{cover.sellerName}
          </p>
        </div>
        <button onClick={handleLike} aria-label={isLiked ? 'Remove from favourites' : 'Save to favourites'} className={`p-1.5 ${isLiked ? 'text-fiti-acc' : 'text-fiti-mute'}`}>
          <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
        </button>
        <button onClick={(e) => { e.stopPropagation(); onShareAffiliate(cover); }} aria-label="Share" className="p-1.5 text-fiti-mute">
          <MoreHorizontal className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
