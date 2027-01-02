import React from 'react';
import { AccountUser, Role } from '../types/account';
import { UserFitProfile } from '../types/schema';
import { UserMenu } from './UserMenu';
import { Coins, Compass, Heart, Plus, Shirt, Sparkles, Store, WandSparkles } from 'lucide-react';

export type TabId = 'home' | 'discover' | 'closet' | 'match' | 'favs' | 'profile' | 'affiliate' | 'studio';

/** Pages that live under a tab but are not in the bar (the account page opens from the avatar menu). */
export const SUB_TABS: TabId[] = ['profile'];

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

type Tab = { id: TabId; label: string; Icon: React.ElementType; color: string };

/**
 * Shoppers: Looks, Discover, Try on, Closet, Saved, with Try on raised in the middle on phones.
 * Sellers: Shop and My Shop.
 */
export const tabsForRole = (role: Role): Tab[] => {
  if (role === 'seller') {
    return [
      { id: 'discover', label: 'Shop', Icon: Compass, color: '' },
      { id: 'studio', label: 'My Shop', Icon: Store, color: '' },
    ];
  }
  return [
    { id: 'home', label: 'Looks', Icon: Sparkles, color: '' },
    { id: 'discover', label: 'Discover', Icon: Compass, color: '' },
    { id: 'match', label: 'Try on', Icon: WandSparkles, color: '' },
    { id: 'closet', label: 'Closet', Icon: Shirt, color: '' },
    { id: 'favs', label: 'Saved', Icon: Heart, color: '' },
  ];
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
  const shopper = user.activeRole !== 'seller';
  const go = (id: TabId) => {
    window.location.hash = '#/';
    onSelectTab(id);
  };

  return (
    <>
      <header
        className="sticky top-0 z-40 w-full glass border-b border-fiti-line"
        style={{ paddingTop: 'env(safe-area-inset-top)' }}
      >
        <div className="max-w-[1440px] mx-auto px-4 sm:px-[max(16px,3vw)] h-14 sm:h-16 flex items-center justify-between gap-3">
          <button
            onClick={() => go(shopper ? 'home' : 'studio')}
            className="shrink-0 font-serif-editorial text-[30px] leading-none text-fiti-ink"
            aria-label="Fiti home"
          >
            Fiti
          </button>

          {/* Laptop and tablet: plain text tabs */}
          <nav className="hidden sm:flex items-center gap-1 text-[15px]" aria-label="Sections">
            {tabs.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => go(id)}
                aria-current={activeTab === id ? 'page' : undefined}
                className={`px-3 md:px-4 h-10 rounded-full font-medium transition ${
                  activeTab === id ? 'bg-fiti-surf text-fiti-ink' : 'text-fiti-mute hover:text-fiti-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2 min-w-0">
            {shopper && (
              <button
                onClick={onOpenCalibration}
                className="hidden md:flex items-center gap-1.5 h-10 px-4 rounded-full border border-fiti-line text-[13px] text-fiti-ink hover:bg-fiti-surf transition"
                title="Your sizes"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                Fits {userProfile.waistInches}" waist
              </button>
            )}
            {shopper && (
              <button
                onClick={onScan}
                aria-label="Add a piece or scan a QR"
                className="w-10 h-10 rounded-full bg-fiti-ink text-white flex items-center justify-center"
              >
                <Plus className="w-5 h-5" />
              </button>
            )}

            {/* Token balance is PRIVATE to the seller */}
            {!shopper && user.seller && (
              <button
                onClick={() => go('studio')}
                className="flex items-center gap-1.5 h-10 px-3 rounded-full bg-fiti-tint text-fiti-acc text-xs font-semibold transition"
                title="Try-on token balance (only you can see this)"
              >
                <Coins className="w-3.5 h-3.5" />
                <span className="tabular-nums">{user.seller.tokenBalance}</span>
                <span className="hidden sm:inline">tokens</span>
              </button>
            )}

            <UserMenu
              user={user}
              onSwitchRole={onSwitchRole}
              onBecomeAffiliate={onBecomeAffiliate}
              onBecomeSeller={onBecomeSeller}
              onLogOut={onLogOut}
              onProfile={shopper ? () => onSelectTab('profile') : undefined}
            />
          </div>
        </div>
      </header>

      {/* Phones: a bottom tab bar with labels, Try on raised in the middle */}
      <nav
        className="sm:hidden fixed inset-x-0 bottom-0 z-40 glass border-t border-fiti-line grid"
        style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))`, paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="Sections"
      >
        {tabs.map(({ id, label, Icon }) => {
          const on = activeTab === id;
          const mid = shopper && id === 'match';
          return (
            <button
              key={id}
              onClick={() => go(id)}
              aria-current={on ? 'page' : undefined}
              className={`h-[58px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${on ? 'text-fiti-ink' : 'text-fiti-mute'}`}
            >
              {mid ? (
                <span className="w-[46px] h-[46px] -mt-4 rounded-full bg-fiti-ink text-white flex items-center justify-center shadow-[0_4px_14px_rgba(0,0,0,.2)]">
                  <Icon className="w-[22px] h-[22px]" strokeWidth={1.8} />
                </span>
              ) : (
                <Icon className="w-[22px] h-[22px]" strokeWidth={on ? 2.2 : 1.7} fill={on && id === 'favs' ? 'currentColor' : 'none'} />
              )}
              {label}
            </button>
          );
        })}
      </nav>
    </>
  );
};
