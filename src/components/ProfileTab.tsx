import React from 'react';
import { ChevronRight, LogOut, Ruler, Shirt, Sparkles, User, Camera } from 'lucide-react';
import { AccountUser } from '../types/account';
import { UserFitProfile } from '../types/schema';

interface Props {
  user: AccountUser;
  profile: UserFitProfile;
  closetCount: number;
  hasTwin: boolean;
  onEditFit: () => void;
  onCloset: () => void;
  onMatch: () => void;
  onEditTwin: () => void;
  onEarnings?: () => void;
  onLogOut: () => void;
}

export const ProfileTab: React.FC<Props> = ({ user, profile, closetCount, hasTwin, onEditFit, onCloset, onMatch, onEditTwin, onEarnings, onLogOut }) => {
  const Row = ({ Icon, title, sub, go }: { Icon: React.ElementType; title: string; sub?: string; go: () => void }) => (
    <button onClick={go} className="w-full flex items-center gap-3 p-3.5 bg-white border border-black/5 rounded-2xl text-left">
      <Icon className="w-5 h-5 text-[#8a6038] shrink-0" />
      <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{title}</span>{sub && <span className="block text-[11px] text-zinc-500 truncate">{sub}</span>}</span>
      <ChevronRight className="w-4 h-4 text-zinc-400" />
    </button>
  );
  return (
    <div className="max-w-md mx-auto px-4 py-5 space-y-2.5">
      <div className="flex items-center gap-3 pb-2">
        <div className="w-14 h-14 rounded-full bg-zinc-200 overflow-hidden">{profile.avatarUrl && <img src={profile.avatarUrl} alt="" className="w-full h-full object-cover" />}</div>
        <div><h2 className="text-lg font-serif-editorial">{profile.name}</h2><p className="text-xs text-zinc-500">@{user.handle}</p></div>
      </div>
      <Row Icon={Ruler} title="My sizes" sub={user.fit ? `${profile.chestInches}" chest · ${profile.waistInches}" waist · ${profile.hipsInches}" hips` : 'Not set yet'} go={onEditFit} />
      <Row Icon={Camera} title="My AI twin" sub={hasTwin ? 'Change or delete your photo. Only you can see it.' : 'Add a full-body photo'} go={onEditTwin} />
      <Row Icon={Shirt} title="My closet" sub={`${closetCount} pieces`} go={onCloset} />
      <Row Icon={Sparkles} title="Outfit match" sub="Build looks for an event or weather" go={onMatch} />
      {onEarnings && <Row Icon={Sparkles} title="Earnings" sub="Your referral links and payouts" go={onEarnings} />}
      <Row Icon={User} title="Edit profile" sub="Name, city, payouts" go={() => { window.location.hash = '#/me'; }} />
      <button onClick={onLogOut} className="w-full flex items-center justify-center gap-2 py-3 text-xs font-semibold text-zinc-500"><LogOut className="w-4 h-4" /> Log out</button>
    </div>
  );
};
