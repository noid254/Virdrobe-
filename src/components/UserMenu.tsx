import React, { useEffect, useRef, useState } from 'react';
import { AccountUser, Role } from '../types/account';
import { Check, ChevronDown, LogOut, Pencil, Store, Tag, User } from 'lucide-react';

const roleLabel: Record<Role, string> = {
  client: 'Client',
  affiliate: 'Reseller',
  seller: 'Seller',
};

interface Props {
  user: AccountUser;
  onSwitchRole: (r: Role) => void;
  onBecomeAffiliate: () => void;
  onBecomeSeller: () => void;
  onLogOut: () => void;
  /** Opens the account page with sizes, twin photo and closet links. */
  onProfile?: () => void;
}

export const Avatar: React.FC<{ src?: string; name: string; className?: string }> = ({ src, name, className = 'w-8 h-8' }) =>
  src ? (
    <img src={src} alt="" className={`${className} rounded-full object-cover bg-zinc-100`} referrerPolicy="no-referrer" />
  ) : (
    <span
      className={`${className} rounded-full bg-fiti-acc text-white font-bold flex items-center justify-center text-xs shrink-0`}
    >
      {(name || '?').trim().charAt(0).toUpperCase()}
    </span>
  );

export const UserMenu: React.FC<Props> = ({ user, onSwitchRole, onBecomeAffiliate, onBecomeSeller, onLogOut, onProfile }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('touchstart', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('touchstart', close);
    };
  }, [open]);

  const go = (hash: string) => {
    setOpen(false);
    window.location.hash = hash;
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 p-0.5 sm:pr-2 rounded-full hover:bg-zinc-100 border border-fiti-line transition"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <Avatar src={user.profile.avatarUrl} name={user.profile.displayName} />
        <span className="hidden sm:inline text-xs text-zinc-900 font-medium max-w-[90px] truncate">
          {roleLabel[user.activeRole]}
        </span>
        <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-zinc-500" />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-[min(18rem,calc(100vw-1.5rem))] bg-white border border-fiti-line rounded-2xl shadow-[0_18px_50px_rgba(0,0,0,.12)] p-2 z-50"
        >
          <div className="px-3 py-2 border-b border-black/5 mb-1">
            <p className="text-sm font-semibold text-zinc-900 truncate">{user.profile.displayName}</p>
            <p className="text-[11px] text-zinc-500 truncate">{user.email}</p>
          </div>

          <p className="px-3 pt-1 pb-0.5 text-[10px] font-mono uppercase tracking-wider text-zinc-500">Switch role</p>
          {user.roles.map((r) => (
            <button
              key={r}
              onClick={() => {
                setOpen(false);
                onSwitchRole(r);
              }}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm hover:bg-zinc-100 ${
                user.activeRole === r ? 'text-zinc-900' : 'text-zinc-700'
              }`}
            >
              <span>{roleLabel[r]}</span>
              {user.activeRole === r && <Check className="w-4 h-4 text-emerald-600" />}
            </button>
          ))}
          {!user.affiliate && (
            <button
              onClick={() => {
                setOpen(false);
                onBecomeAffiliate();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-fiti-acc hover:bg-fiti-acc/10"
            >
              <Tag className="w-4 h-4" /> Become a reseller (earn commission)
            </button>
          )}
          {!user.seller && (
            <button
              onClick={() => {
                setOpen(false);
                onBecomeSeller();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-fiti-acc hover:bg-fiti-acc/10"
            >
              <Store className="w-4 h-4" /> Open a seller shop
            </button>
          )}

          <div className="border-t border-black/5 mt-1 pt-1">
            {onProfile && (
              <button
                onClick={() => { setOpen(false); window.location.hash = '#/'; onProfile(); }}
                className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-zinc-700 hover:bg-zinc-100"
              >
                <User className="w-4 h-4" /> Your sizes, twin and account
              </button>
            )}
            <button
              onClick={() => go(`#/u/${user.handle}`)}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-zinc-700 hover:bg-zinc-100"
            >
              <User className="w-4 h-4" /> View my public profile
            </button>
            <button
              onClick={() => go('#/me')}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-zinc-700 hover:bg-zinc-100"
            >
              <Pencil className="w-4 h-4" /> Edit profile
            </button>
            <button
              onClick={() => {
                setOpen(false);
                onLogOut();
              }}
              className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm text-zinc-700 hover:bg-zinc-100"
            >
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
