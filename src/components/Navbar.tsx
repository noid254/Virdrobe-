import React from 'react';
import { AccountUser, Role } from '../types/account';
import { UserFitProfile } from '../types/schema';
import { UserMenu } from './UserMenu';
import { Coins, Compass, Heart, Home, Plus, SlidersHorizontal, Store, Tag, User } from 'lucide-react';

export type TabId = 'home' | 'discover' | 'closet' | 'match' | 'favs' | 'profile' | 'affiliate' | 'studio';

/** Pages that live under a tab but are not in the bar (Closet and Match open from Home and Profile). */
export const SUB_TABS: TabId[] = ['closet', 'match'];

interface Props {
  activeTab: TabId;
  onSelectTab: (tab: TabId) => void;
  user: AccountUser;
  userProfile: UserFitProfile;
  onOpenCalibration: () => void;
  onScan: () => void;
  onSwitchRole: (r: Role) => void;
  onBecomeAffiliate: () => void;
  onBecomeSeller: () => void;
  onLogOut: () => void;
}

export const tabsForRole = (role: Role): { id: TabId; label: string; Icon: React.ElementType; color: string }[] => {
  if (role === 'seller') {
    return [
      { id: 'discover', label: 'Shop', Icon: Compass, color: 'text-[#8a6038]' },
      { id: 'studio', label: 'My Shop', Icon: Store, color: 'text-purple-600' },
    ];
  }
  const tabs = [
    { id: 'home' as TabId, label: 'Home', Icon: Home, color: 'text-[#b8895c]' },
    { id: 'discover' as TabId, label: 'Discover', Icon: Compass, color: 'text-[#8a6038]' },
    { id: 'favs' as TabId, label: 'Favourites', Icon: Heart, color: 'text-[#b8895c]' },
    { id: 'profile' as TabId, label: 'Profile', Icon: User, color: 'text-[#8a6038]' },
  ];
  return tabs;
};

export const Navbar: React.FC<Props> = ({
  activeTab,
  onSelectTab,
  user,
  userProfile,
  onOpenCalibration,
  onScan,
  onSwitchRole,
  onBecomeAffiliate,
  onBecomeSeller,
  onLogOut,
}) => {
  const tabs = tabsForRole(user.activeRole);
  const showFit = user.activeRole !== 'seller';

  return (
    <>
      <header className="sticky top-0 z-40 w-full bg-[#f4f2ee]/90 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-4 h-12 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            onClick={() => {
              window.location.hash = '#/';
              onSelectTab(user.activeRole === 'seller' ? 'studio' : 'home');
            }}
            className="flex items-center gap-2 group shrink-0"
            aria-label="Fiti Closet home"
          >
            <div className="hidden sm:block w-9 h-9 rounded-xl bg-gradient-to-tr from-[#b8895c] via-amber-500 to-[#b8895c] p-[1px] shadow-lg shadow-[#b8895c]/20 group-hover:scale-105 transition">
              <div className="w-full h-full bg-[#f4f2ee] rounded-[11px] flex items-center justify-center">
                <span className="font-masthead text-[#8a6038] font-black text-sm">F</span>
              </div>
            </div>
            <div className="text-left">
              <span className="font-masthead text-sm sm:text-xl font-black text-zinc-900 tracking-[0.2em] uppercase block leading-none">
                FITI CLOSET
              </span>
              <p className="text-[9px] font-mono text-zinc-500 tracking-wider hidden md:block mt-1">
                WHERE IT FITS — SHOP • FIT • THRIFT
              </p>
            </div>
          </button>

          {/* Desktop / tablet tabs */}
          <nav className="hidden sm:flex items-center bg-white/90 border border-black/5 rounded-2xl p-1 text-xs">
            {tabs.map(({ id, label, Icon, color }) => (
              <button
                key={id}
                onClick={() => {
                  window.location.hash = '#/';
                  onSelectTab(id);
                }}
                className={`px-3 md:px-4 py-1.5 rounded-xl font-medium transition flex items-center gap-1.5 ${
                  activeTab === id ? 'bg-black text-white font-semibold shadow-md' : 'text-zinc-500 hover:text-zinc-900'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${color}`} />
                <span>{label}</span>
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 min-w-0">
            {showFit && (
              <button onClick={onScan} className="hidden sm:flex items-center gap-1 px-3 py-1.5 rounded-xl bg-black text-white text-xs font-semibold"><Plus className="w-3.5 h-3.5" /> Add</button>
            )}
            {showFit && (
              <button
                onClick={onOpenCalibration}
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/80 hover:bg-zinc-100 border border-black/10 text-xs text-zinc-700 transition shadow"
                title="Recalibrate your measurements and digital twin"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-mono text-[11px] text-zinc-900 hidden lg:inline">
                  {userProfile.chestInches}"B / {userProfile.waistInches}"W / {userProfile.hipsInches}"H
                </span>
                <span className="font-mono text-[11px] text-zinc-900 lg:hidden">{userProfile.waistInches}"W</span>
                <SlidersHorizontal className="w-3 h-3 text-[#8a6038]" />
              </button>
            )}

            {/* Token balance is PRIVATE to the seller */}
            {user.activeRole === 'seller' && user.seller && (
              <button
                onClick={() => onSelectTab('studio')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 text-amber-700 text-xs font-mono transition"
                title="Try-on token balance (only you can see this)"
              >
                <Coins className="w-3.5 h-3.5 text-amber-600" />
                <span>{user.seller.tokenBalance}</span>
                <span className="hidden sm:inline">tokens</span>
              </button>
            )}

            <UserMenu
              user={user}
              onSwitchRole={onSwitchRole}
              onBecomeAffiliate={onBecomeAffiliate}
              onBecomeSeller={onBecomeSeller}
              onLogOut={onLogOut}
            />
          </div>
        </div>
      </header>

      {/* Mobile bottom navigation: one floating pill, icons only */}
      <nav
        className="sm:hidden fixed inset-x-0 z-40 flex justify-center pointer-events-none"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 12px)' }}
      >
        <div className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-full bg-white/95 backdrop-blur-xl shadow-[0_8px_30px_rgba(0,0,0,0.12)] border border-black/5">
          {tabs.map(({ id, label, Icon }, i) => (
            <React.Fragment key={id}>
              {i === 2 && user.activeRole !== 'seller' && (
                <button onClick={onScan} aria-label="Camera or scan a QR" className="w-11 h-11 rounded-full bg-black text-white flex items-center justify-center mx-0.5">
                  <Plus className="w-5 h-5" />
                </button>
              )}
              <button
                onClick={() => { window.location.hash = '#/'; onSelectTab(id); }}
                aria-label={label}
                aria-current={activeTab === id ? 'page' : undefined}
                className={`w-11 h-11 rounded-full flex items-center justify-center transition ${activeTab === id ? 'text-zinc-900' : 'text-zinc-400'}`}
              >
                <Icon className="w-[22px] h-[22px]" strokeWidth={activeTab === id ? 2.4 : 1.8} fill={activeTab === id && (id === 'favs' || id === 'home') ? 'currentColor' : 'none'} />
              </button>
            </React.Fragment>
          ))}
        </div>
      </nav>
    </>
  );
};
