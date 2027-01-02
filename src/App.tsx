import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { UserFitProfile, DigitalTwin, Garment, MagazineCover } from './types/schema';
import { Role, SavedLook, FavPiece } from './types/account';
import { initialUserProfile, initialDigitalTwin, initialMagazineCovers, initialClosetGarments, discoverMarketGarments, evaluateGarmentFit } from './data/mockDatabase';
import { useAuth } from './auth/AuthContext';
import { api, pct, money } from './lib/api';
import { useHashRoute } from './lib/useHashRoute';
import { Navbar, TabId, tabsForRole, SUB_TABS } from './components/Navbar';
import { AuthPage } from './components/AuthPage';
import { SwipeableDiscoverFeed } from './components/SwipeableDiscoverFeed';
import { MyVirdrobeCloset } from './components/MyVirdrobeCloset';
import { SellerStudio } from './components/SellerStudio';
import { AffiliateHub } from './components/AffiliateHub';
import { ProfileView } from './components/ProfileView';
import { ProfileEditor } from './components/ProfileEditor';
import { SharedTryOnPage } from './components/SharedTryOnPage';
import { RoleSetupModal } from './components/RoleSetupModal';
import { DigitalTwinOnboardingModal } from './components/DigitalTwinOnboardingModal';
import { VirtualTryOnModal } from './components/VirtualTryOnModal';
import { NoLongerFitsModal } from './components/NoLongerFitsModal';
import { AddGarmentModal } from './components/AddGarmentModal';
import { FitiHome } from './components/FitiHome';
import { FitiSetup, SetupResult } from './components/FitiSetup';
import { starterCloset } from './lib/starter';
import { AddSheet } from './components/AddSheet';
import { ScanQr } from './components/ScanQr';
import { FavouritesView } from './components/FavouritesView';
import { ProfileTab } from './components/ProfileTab';
import { SizeInput, measurementsFromSizes, profileSizeFor } from './lib/sizes';
import { TwinEditor } from './components/TwinEditor';
import { OutfitMatcher } from './components/OutfitMatcher';
import { SavedLookSheet } from './components/SavedLookSheet';
import { Outfit, outfitItems } from './lib/stylist';
import { Weather, loadWeather } from './lib/weather';
import { ShareCoverImage } from './components/ShareCoverImage';
import { Copy, Loader2, Share2, ShieldCheck, Sparkles, Tag } from 'lucide-react';

/** A short, stable id for a saved look (the server keeps ids to letters, digits, _ and -). */
const lookKey = (outfitId: string) => {
  let h = 5381;
  for (let i = 0; i < outfitId.length; i++) h = ((h * 33) ^ outfitId.charCodeAt(i)) >>> 0;
  return 'l' + h.toString(36);
};

const isTryOnCover = (c: MagazineCover) => c.id.startsWith('cover_try_');
const tryOnIdOf = (c: MagazineCover) => c.id.slice('cover_'.length);

export default function App() {
  const { user, loading, logOut, switchRole, saveAccount } = useAuth();
  const [route] = useHashRoute();

  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [digitalTwin, setDigitalTwin] = useState<DigitalTwin>(initialDigitalTwin);
  const [triedOnGarmentIds, setTriedOnGarmentIds] = useState<string[]>([]);
  const [feed, setFeed] = useState<{ listingCovers: MagazineCover[]; tryOnCovers: MagazineCover[] }>({
    listingCovers: [],
    tryOnCovers: [],
  });
  const [sessionCovers, setSessionCovers] = useState<MagazineCover[]>([]);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [matchSeed, setMatchSeed] = useState<{ nonce: number; outfit?: Outfit | null; focusPrompt?: boolean }>({ nonce: 0 });
  const [openLook, setOpenLook] = useState<SavedLook | null>(null);

  const [isCalibrationOpen, setIsCalibrationOpen] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [setupSaving, setSetupSaving] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [selectedTryOnCover, setSelectedTryOnCover] = useState<MagazineCover | null>(null);
  const [selectedResaleGarment, setSelectedResaleGarment] = useState<Garment | null>(null);
  const [isAddGarmentOpen, setIsAddGarmentOpen] = useState(false);
  const [shareCover, setShareCover] = useState<{ cover: MagazineCover; link: string } | null>(null);
  const [roleSetup, setRoleSetup] = useState<null | 'affiliate' | 'seller'>(null);
  const [showAuth, setShowAuth] = useState(false);
  const [authNote, setAuthNote] = useState<string | undefined>();
  // A try-on the person asked for before they had an account or sizes: finished as soon as they are ready.
  const [pendingCover, setPendingCover] = useState<MagazineCover | null>(null);
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [showTwinEditor, setShowTwinEditor] = useState(false);
  const [editingGarment, setEditingGarment] = useState<Garment | null>(null);
  const [showScan, setShowScan] = useState(false);
  const [cameraFile, setCameraFile] = useState<File | null>(null);
  // Sizes a visitor gave before signing up: kept on this phone only, saved to the account at sign-up.
  const [localSizes, setLocalSizes] = useState<SizeInput | null>(() => {
    try { return JSON.parse(localStorage.getItem('fiti_sizes') || 'null'); } catch { return null; }
  });
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMessage(null), 4500);
  }, []);

  const loadFeed = useCallback(() => {
    api<{ listingCovers: MagazineCover[]; tryOnCovers: MagazineCover[] }>('/api/feed')
      .then(setFeed)
      .catch(() => undefined);
  }, []);
  useEffect(loadFeed, [loadFeed]);

  // ---- Derived per-account data ----
  const userProfile: UserFitProfile = useMemo(() => {
    if (!user) {
      return localSizes
        ? { ...initialUserProfile, gender: localSizes.gender, ...measurementsFromSizes(localSizes), fitPreference: 'tailored' }
        : initialUserProfile;
    }
    const base: UserFitProfile = user.fit ? { ...initialUserProfile, ...user.fit } : { ...initialUserProfile };
    return {
      ...base,
      userId: user.id,
      name: user.profile.displayName,
      email: user.email,
      avatarUrl: user.profile.avatarUrl || base.avatarUrl,
      location: { ...base.location, city: user.profile.city || base.location.city },
    };
  }, [user, localSizes]);

  const closetGarments: Garment[] = useMemo(() => (user?.closet as Garment[]) || [], [user?.closet]);
  const looks: SavedLook[] = useMemo(() => user?.looks || [], [user?.looks]);
  const favs: FavPiece[] = useMemo(() => user?.favs || [], [user?.favs]);
  const hasTwin = !!(user?.twin as any)?.photoUrl;

  // Wake the try-on GPU as soon as a shopper is in, and every few minutes while the tab is open.
  useEffect(() => {
    if (!user || user.activeRole === 'seller') return;
    const ping = () => { if (document.visibilityState === 'visible') api('/api/warm-gpu', { body: {} }).catch(() => undefined); };
    ping();
    const t = setInterval(ping, 4 * 60_000);
    return () => clearInterval(t);
  }, [user?.id, user?.activeRole]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user && user.activeRole !== 'seller') loadWeather().then(setWeather);
  }, [user?.id, user?.activeRole]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (user?.twin) setDigitalTwin({ ...initialDigitalTwin, ...user.twin, userId: user.id });
  }, [user?.id, user?.twin]);

  useEffect(() => {
    if (user) setShowAuth(false);
  }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Try-on the person asked for before they were ready: open it the moment they have sizes and a photo.
  useEffect(() => {
    if (user && pendingCover && user.fit && (user.twin as any)?.photoUrl) {
      openTryOn(pendingCover);
      setPendingCover(null);
    }
  }, [user?.fit, user?.twin, pendingCover]); // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the active tab valid for the active role.
  useEffect(() => {
    if (!user) return;
    const allowed: TabId[] = [...tabsForRole(user.activeRole).map((t) => t.id), ...(user.activeRole === 'seller' ? [] : SUB_TABS), ...(user.affiliate ? (['affiliate'] as TabId[]) : [])];
    if (!allowed.includes(activeTab)) setActiveTab(user.activeRole === 'seller' ? 'studio' : 'home');
  }, [user?.activeRole]); // eslint-disable-line react-hooks/exhaustive-deps

  // Shop pieces that already fit this person: what "mix with new items" may use.
  const shopGarments: Garment[] = useMemo(() => {
    if (!user?.fit) return [];
    const mine = new Set(closetGarments.map((g) => g.id));
    const seen = new Set<string>();
    const out: Garment[] = [];
    for (const c of [...feed.listingCovers, ...initialMagazineCovers]) {
      const g = c.garment;
      if (!g || mine.has(g.id) || seen.has(g.id)) continue;
      seen.add(g.id);
      if (evaluateGarmentFit(userProfile, g).isMatch) out.push(g);
      if (out.length >= 60) break;
    }
    return out;
  }, [user?.fit, closetGarments, feed.listingCovers, userProfile]);

  // One sponsored piece per day, rotating, chosen only from pieces that already fit this person.
  const sponsor: Garment | undefined = useMemo(() => {
    const pool = shopGarments.filter((g) => g.sponsored && g.inStock);
    if (!pool.length) return undefined;
    const day = Math.floor(Date.now() / 86_400_000);
    return pool[day % pool.length];
  }, [shopGarments]);

  const covers = useMemo(
    () => [...sessionCovers, ...feed.tryOnCovers, ...feed.listingCovers, ...initialMagazineCovers],
    [sessionCovers, feed]
  );

  // ---- Actions ----
  const requireSignIn = (note?: string) => {
    setAuthNote(typeof note === 'string' ? note : undefined);
    setShowAuth(true);
  };

  const saveCloset = (next: Garment[]) => {
    saveAccount({ closet: next }).catch((e) => showToast(e.message));
  };

  const handleSaveProfile = async (updatedProfile: UserFitProfile, updatedTwin: DigitalTwin) => {
    try {
      await saveAccount({ fit: updatedProfile, twin: updatedTwin });
      setDigitalTwin(updatedTwin);
      showToast(`Fit saved: ${updatedProfile.chestInches}"-${updatedProfile.waistInches}"-${updatedProfile.hipsInches}". Discover now shows what fits you.`);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleFinishSetup = async (r: SetupResult) => {
    if (!user) return;
    setSetupSaving(true);
    setSetupError('');
    try {
      const fit: UserFitProfile = {
        ...userProfile,
        gender: r.gender,
        ...r.measurements,
        fitPreference: 'tailored',
      };
      const twin: DigitalTwin = { ...digitalTwin, userId: user.id, photoUrl: r.photo, createdWithAi: false };
      const samples = starterCloset(
        [...initialClosetGarments, ...discoverMarketGarments],
        r.interests, r.gender,
        { userId: user.id, name: userProfile.name, city: userProfile.location.city, chest: fit.chestInches, waist: fit.waistInches, hips: fit.hipsInches }
      );
      await saveAccount({ fit, twin, closet: [...samples, ...closetGarments] });
      setDigitalTwin(twin);
      setShowSetup(false);
      setActiveTab('home');
      showToast(pendingCover ? 'You are set. Dressing you now.' : 'You are set. Try on any piece, and add your own clothes to your closet.');
    } catch (e: any) {
      setSetupError(e.message || 'Could not save. Please try again.');
    } finally {
      setSetupSaving(false);
    }
  };

  const fitFromSizes = (input: SizeInput): UserFitProfile => ({
    ...userProfile,
    gender: input.gender,
    ...measurementsFromSizes(input),
    fitPreference: 'tailored',
  });

  const handleQuickSizes = async (input: SizeInput) => {
    if (!user) {
      try { localStorage.setItem('fiti_sizes', JSON.stringify(input)); } catch { /* private mode */ }
      setLocalSizes(input);
      return;
    }
    try {
      await saveAccount({ fit: fitFromSizes(input) });
    } catch (e: any) {
      showToast(e.message);
    }
  };

  // A visitor who gave sizes and then signed up keeps them.
  useEffect(() => {
    if (user && !user.fit && localSizes) saveAccount({ fit: fitFromSizes(localSizes) }).catch(() => undefined);
  }, [user?.id, user?.fit]); // eslint-disable-line react-hooks/exhaustive-deps

  const isFav = (c: MagazineCover) => favs.some((f) => f.id === c.garmentId);
  const handleToggleFav = (c: MagazineCover) => {
    if (!user) return requireSignIn('Create a free account to keep favourites.');
    const next: FavPiece[] = isFav(c)
      ? favs.filter((f) => f.id !== c.garmentId)
      : [{
          id: c.garmentId,
          coverId: c.id,
          title: c.garment.title,
          category: c.garment.category,
          price: c.garment.price,
          imageUrl: c.garment.imageUrl.startsWith('data:') ? c.coverImageUrl : c.garment.imageUrl,
          sellerName: c.sellerName,
          savedAt: new Date().toISOString(),
        }, ...favs];
    saveAccount({ favs: next }).catch((e) => showToast(e.message));
  };
  const handleRemoveFav = (id: string) => saveAccount({ favs: favs.filter((f) => f.id !== id) }).catch((e) => showToast(e.message));
  const handleTryOnFav = (f: FavPiece) => {
    const c = covers.find((x) => x.garmentId === f.id || x.id === f.coverId);
    if (c) handleTryOnCover(c);
    else showToast('That piece is no longer listed.');
  };

  const handleQrResult = (text: string) => {
    setShowScan(false);
    try {
      const u = new URL(text, window.location.origin);
      if (u.origin === window.location.origin) {
        window.location.hash = u.hash || '#/';
        setActiveTab('discover');
      } else {
        window.open(u.toString(), '_blank', 'noopener');
      }
    } catch {
      showToast('That code is not a shop link.');
    }
  };

  const handleClearSamples = () => saveCloset(closetGarments.filter((g) => !g.demo));

  const openTryOn = (cover: MagazineCover) => {
    setSelectedTryOnCover(cover);
    if (!triedOnGarmentIds.includes(cover.garmentId)) setTriedOnGarmentIds((p) => [...p, cover.garmentId]);
  };

  // Anyone can browse. Trying on needs an account, sizes and a photo: ask for exactly what is missing.
  const handleTryOnCover = (cover: MagazineCover) => {
    if (!user) {
      setPendingCover(cover);
      return requireSignIn('Create a free account to try this on you. It takes a minute: your photo and sizes.');
    }
    if (!user.fit || !hasTwin) {
      setPendingCover(cover);
      setShowSetup(true);
      return;
    }
    openTryOn(cover);
  };

  const handleTryOnServed = (_sellerId: string, _title: string, garmentId: string) => {
    api('/api/tryon-events', { body: { garmentId } }).catch(() => undefined);
  };

  const handlePublishCover = async (created: MagazineCover): Promise<string> => {
    const rec = await api<{ id: string; cover: MagazineCover }>('/api/tryons', {
      body: { garmentId: created.garmentId, cover: created, origin: window.location.origin, caption: created.headline },
    });
    setFeed((f) => ({ ...f, tryOnCovers: [rec.cover, ...f.tryOnCovers] }));
    showToast('Published. Your try-on is live on Discover.');
    return rec.cover.qrCodeData;
  };

  const handleShareCover = async (cover: MagazineCover) => {
    if (!user) return requireSignIn();
    try {
      if (isTryOnCover(cover) && cover.creatorId === user.id) {
        setShareCover({ cover, link: cover.qrCodeData });
        return;
      }
      // Sharing someone else's pin creates YOUR tracked link for it.
      const rec = await api<{ id: string; cover: MagazineCover }>('/api/tryons', {
        body: { garmentId: cover.garmentId, cover: { coverImageUrl: cover.coverImageUrl, headline: cover.headline, subheading: cover.subheading, stylingTip: cover.stylingTip }, origin: window.location.origin },
      });
      setFeed((f) => ({ ...f, tryOnCovers: [rec.cover, ...f.tryOnCovers] }));
      setShareCover({ cover: rec.cover, link: rec.cover.qrCodeData });
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleBuy = async (garmentId: string, tryOnId?: string) => {
    if (!user) return requireSignIn('Create a free account to place your order.');
    try {
      await api('/api/orders', { body: { garmentId, tryOnId } });
      showToast('Order placed. The seller will confirm and contact you about payment and delivery.');
    } catch (e: any) {
      showToast(e.message);
    }
  };
  const handleBuyCover = (c: MagazineCover) => handleBuy(c.garmentId, isTryOnCover(c) ? tryOnIdOf(c) : undefined);

  const handleSwitchRole = async (r: Role) => {
    try {
      await switchRole(r);
      window.location.hash = '#/';
      setActiveTab(r === 'seller' ? 'studio' : 'home');
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleConfirmListResale = (garmentId: string, resalePrice: number, resaleDescription: string) => {
    saveCloset(
      closetGarments.map((g) => (g.id === garmentId ? { ...g, resaleStatus: 'listed' as const, resalePrice, resaleDescription } : g))
    );
    const g = closetGarments.find((x) => x.id === garmentId);
    if (g) {
      const resaleCover: MagazineCover = {
        id: `cover_resale_${Date.now()}`,
        garmentId: g.id,
        garment: { ...g, price: resalePrice, inStock: true },
        sellerId: userProfile.userId,
        sellerName: `${userProfile.name.toUpperCase()} THRIFT ARCHIVE`,
        masthead: `${userProfile.name.split(' ')[0].toUpperCase()} ARCHIVE`,
        issueTag: 'CIRCULAR THRIFT',
        headline: `PRE-LOVED ${g.brand.toUpperCase()}`,
        subheading: resaleDescription,
        editorialCopy: `Outgrown by ${userProfile.name}. Verified condition in ${g.fabric}.`,
        coverImageUrl: g.imageUrl,
        qrCodeData: '',
        affiliateCommissionRate: 0.1,
        tryOnCount: 0,
        likes: 0,
        stylingTip: `Sits at an exact ${g.measurements.waistMin}"-${g.measurements.waistMax}" waist.`,
      };
      setSessionCovers((p) => [resaleCover, ...p]);
    }
    showToast(`Listed for ${money(resalePrice)}. (Resale listings are shown to you this session; open a seller shop to publish permanently.)`);
  };

  const goMatch = (opts: { outfit?: Outfit | null; focusPrompt?: boolean } = {}) => {
    setMatchSeed((m) => ({ nonce: m.nonce + 1, ...opts }));
    window.location.hash = '#/';
    setActiveTab('match');
  };

  const handleSaveLook = async (outfit: Outfit, renderUrl: string, occasion: string, name: string) => {
    const id = lookKey(outfit.id);
    const rest = looks.filter((l) => l.id !== id);
    const look: SavedLook = {
      id,
      name: (occasion ? `${name}: ${occasion}` : name).slice(0, 80),
      occasion,
      createdAt: new Date().toISOString(),
      renderUrl,
      items: outfitItems(outfit).map((g) => ({
        id: g.id, title: g.title, category: g.category, color: g.color, price: g.price,
        imageUrl: g.cutoutImageUrl || g.imageUrl, owned: closetGarments.some((c) => c.id === g.id),
      })),
    };
    try {
      await saveAccount({ looks: [look, ...rest] });
      showToast('Look saved.');
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleDeleteLook = async (id: string) => {
    try {
      await saveAccount({ looks: looks.filter((l) => l.id !== id) });
      setOpenLook(null);
    } catch (e: any) {
      showToast(e.message);
    }
  };

  const handleAddNewGarment = (garment: Garment) => {
    if (closetGarments.some((g) => g.id === garment.id)) {
      saveCloset(closetGarments.map((g) => (g.id === garment.id ? garment : g)));
      showToast(`Saved changes to ${garment.title}.`);
      return;
    }
    saveCloset([garment, ...closetGarments]);
    showToast(`Added ${garment.title} to your wardrobe.`);
  };

  const handleDeleteGarment = (id: string) => {
    saveCloset(closetGarments.filter((g) => g.id !== id));
    showToast('Removed from your closet.');
  };

  const handleSaveTwinPhoto = async (photoUrl: string) => {
    if (!user) return;
    const twin: DigitalTwin = { ...digitalTwin, userId: user.id, photoUrl, createdWithAi: false };
    await saveAccount({ twin });
    setDigitalTwin(twin);
    showToast(photoUrl ? 'Your twin photo is updated.' : 'Your twin photo is deleted.');
  };

  const handleSaveTwinSizes = async (input: SizeInput) => {
    await saveAccount({ fit: fitFromSizes(input) });
    showToast('Your sizes are saved. Discover now shows what fits.');
    setShowTwinEditor(false);
  };

  // ---- Screens ----
  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-zinc-500">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  const publicRoute = route.name === 'profile' || route.name === 'tryon';

  if (!user && showAuth) {
    return (
      <AuthPage
        note={authNote || 'Sign in or create an account to continue.'}
        onBack={() => { setShowAuth(false); setPendingCover(null); }}
        onSignedUp={() => setShowSetup(true)}
      />
    );
  }

  const toast = toastMessage && (
    <div
      role="status"
      className="fixed bottom-[calc(76px+env(safe-area-inset-bottom))] sm:bottom-7 left-1/2 -translate-x-1/2 w-[min(92vw,26rem)] z-[60] bg-fiti-ink text-white px-4 py-3 rounded-[22px] shadow-[0_10px_30px_rgba(0,0,0,.2)] flex items-start gap-2.5 text-sm font-medium"
    >
      <Sparkles className="w-4 h-4 text-white/70 shrink-0 mt-0.5" />
      <span>{toastMessage}</span>
    </div>
  );

  // Signed-out visitor following a shared link or a public profile
  if (!user) {
    return (
      <div className="min-h-screen bg-white text-zinc-900">
        {toast}
        <header className="sticky top-0 z-40 glass border-b border-fiti-line h-14 sm:h-16 px-4 sm:px-[max(16px,3vw)] flex items-center justify-between" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <a href="#/" className="font-serif-editorial text-[30px] leading-none">Fiti</a>
          <button onClick={() => requireSignIn()} className="h-10 px-4 rounded-full bg-fiti-ink text-white text-sm font-semibold">Sign up</button>
        </header>
        {!publicRoute && (
          <>
            <div className="max-w-[1440px] mx-auto px-4 sm:px-[max(16px,3vw)] pt-6 sm:pt-10">
              <h1 className="text-[34px] sm:text-[48px] leading-[1.05] font-serif-editorial">See it on you before you buy.</h1>
              <p className="mt-2 text-[15px] sm:text-base text-fiti-mute max-w-xl">Only clothes that fit you, from sellers near you. Tell us your size, then tap <strong>Try on me</strong>.</p>
            </div>
            <SwipeableDiscoverFeed
              covers={covers}
              userProfile={userProfile}
              hasSizes={!!localSizes}
              onSizes={handleQuickSizes}
              onTryOn={handleTryOnCover}
              onShareAffiliate={handleShareCover}
              onBuy={handleBuyCover}
              onOpenCalibration={() => setLocalSizes(null)}
              triedOnGarmentIds={[]}
              isFav={() => false}
              onToggleFav={() => requireSignIn('Create a free account to keep favourites.')}
            />
          </>
        )}
        {route.name === 'profile' && <ProfileView handle={route.handle} onTryOn={() => requireSignIn('Create a free account to try this on you.')} onBuy={() => requireSignIn('Create a free account to place your order.')} />}
        {route.name === 'tryon' && <SharedTryOnPage id={route.id} signedIn={false} onTryOn={() => requireSignIn('Create a free account to try this on you.')} onBuy={() => requireSignIn('Create a free account to place your order.')} />}
      </div>
    );
  }

  const isAffiliate = !!user.affiliate;

  return (
    <div className="min-h-screen bg-white text-zinc-900 flex flex-col selection:bg-fiti-acc/30">
      {toast}

      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        userProfile={userProfile}
        onOpenCalibration={() => setIsCalibrationOpen(true)}
        onScan={() => setShowAddSheet(true)}
        onSwitchRole={handleSwitchRole}
        onBecomeAffiliate={() => setRoleSetup('affiliate')}
        onBecomeSeller={() => setRoleSetup('seller')}
        onLogOut={logOut}
      />

      <main className="flex-1 pb-[calc(96px+env(safe-area-inset-bottom))] sm:pb-16 bg-white text-zinc-900">
        {route.name === 'profile' && (
          <ProfileView
            handle={route.handle}
            currentHandle={user.handle}
            onTryOn={handleTryOnCover}
            onBuy={(id, t) => handleBuy(id, t)}
          />
        )}
        {route.name === 'tryon' && (
          <SharedTryOnPage id={route.id} signedIn onTryOn={handleTryOnCover} onBuy={(id, t) => handleBuy(id, t)} />
        )}
        {route.name === 'me' && <ProfileEditor key={user.id} user={user} />}

        {route.name === 'home' && (
          <>
            {activeTab === 'home' && (
              <FitiHome
                name={userProfile.name}
                closet={closetGarments}
                weather={weather}
                looks={looks}
                twinPhoto={hasTwin ? digitalTwin.photoUrl : undefined}
                sponsor={sponsor}
                onBuySponsor={(g) => handleBuy(g.id)}
                onEditTwin={() => setShowTwinEditor(true)}
                needsSetup={!user.fit || !hasTwin}
                onSetup={() => setShowSetup(true)}
                onClearSamples={handleClearSamples}
                onAdd={() => setIsAddGarmentOpen(true)}
                onMatch={(o) => goMatch({ focusPrompt: o?.focusPrompt })}
                onWearToday={(outfit) => goMatch({ outfit })}
                onExploreCloset={() => setActiveTab('closet')}
                onDiscover={() => setActiveTab('discover')}
                onOpenLook={setOpenLook}
              />
            )}

            {activeTab === 'match' && (
              <OutfitMatcher
                key={matchSeed.nonce}
                closet={closetGarments}
                shop={shopGarments}
                weather={weather}
                twinPhoto={hasTwin ? digitalTwin.photoUrl : undefined}
                hasTwin={hasTwin}
                isSaved={(o) => looks.some((l) => l.id === lookKey(o.id))}
                seedOutfit={matchSeed.outfit}
                autoFocusPrompt={matchSeed.focusPrompt}
                onAddItem={() => setIsAddGarmentOpen(true)}
                onSave={handleSaveLook}
                onBuy={(g) => handleBuy(g.id)}
                onCreateTwin={() => setIsCalibrationOpen(true)}
              />
            )}

            {activeTab === 'discover' && (
              <SwipeableDiscoverFeed
                covers={covers}
                userProfile={userProfile}
                onTryOn={handleTryOnCover}
                onShareAffiliate={handleShareCover}
                onBuy={handleBuyCover}
                onOpenCalibration={() => (user.fit ? setIsCalibrationOpen(true) : setShowSetup(true))}
                triedOnGarmentIds={triedOnGarmentIds}
                hasSizes={!!user.fit}
                onSizes={handleQuickSizes}
                isFav={isFav}
                onToggleFav={handleToggleFav}
              />
            )}

            {activeTab === 'closet' && (
              <MyVirdrobeCloset
                closetGarments={closetGarments}
                digitalTwin={digitalTwin}
                userProfile={userProfile}
                onUpdateOutfit={(newOutfit) => setDigitalTwin((prev) => ({ ...prev, activeOutfit: newOutfit }))}
                onMoveToResale={setSelectedResaleGarment}
                onAddNewGarment={() => setIsAddGarmentOpen(true)}
                onEditGarment={setEditingGarment}
              />
            )}

            {activeTab === 'favs' && (
              <FavouritesView
                favs={favs}
                looks={looks}
                onTryOn={handleTryOnFav}
                onRemove={handleRemoveFav}
                onOpenLook={setOpenLook}
                onDeleteLook={handleDeleteLook}
                onDiscover={() => setActiveTab('discover')}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileTab
                user={user}
                profile={userProfile}
                closetCount={closetGarments.filter((g) => !g.demo).length}
                hasTwin={hasTwin}
                onEditFit={() => (user.fit ? setIsCalibrationOpen(true) : setShowSetup(true))}
                onEditTwin={() => (hasTwin || user.fit ? setShowTwinEditor(true) : setShowSetup(true))}
                onCloset={() => setActiveTab('closet')}
                onMatch={() => goMatch()}
                onEarnings={isAffiliate ? () => setActiveTab('affiliate') : undefined}
                onLogOut={logOut}
              />
            )}

            {activeTab === 'affiliate' && isAffiliate && <AffiliateHub user={user} onToast={showToast} />}
            {activeTab === 'studio' && user.seller && <SellerStudio user={user} onToast={showToast} onFeedChanged={loadFeed} />}
          </>
        )}
      </main>

      <footer className="hidden sm:block border-t border-fiti-line py-6 px-[max(16px,3vw)] bg-white text-[13px] text-fiti-mute">
        <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-4">
          <span><span className="font-serif-editorial text-xl text-fiti-ink mr-2">Fiti</span>Your closet, restyled every morning.</span>
          <span className="flex items-center gap-1 text-emerald-600">
            <ShieldCheck className="w-3.5 h-3.5" /> Exact-fit matching
          </span>
        </div>
      </footer>

      <DigitalTwinOnboardingModal
        isOpen={isCalibrationOpen}
        onClose={() => setIsCalibrationOpen(false)}
        profile={userProfile}
        digitalTwin={digitalTwin}
        onSaveProfile={handleSaveProfile}
      />

      <VirtualTryOnModal
        isOpen={!!selectedTryOnCover}
        onClose={() => setSelectedTryOnCover(null)}
        cover={selectedTryOnCover}
        userProfile={userProfile}
        digitalTwin={digitalTwin}
        onPublishCover={handlePublishCover}
        onDeductSellerToken={handleTryOnServed}
        isAffiliate={isAffiliate}
        onRegisterAffiliate={() => setRoleSetup('affiliate')}
      />

      <NoLongerFitsModal
        isOpen={!!selectedResaleGarment}
        onClose={() => setSelectedResaleGarment(null)}
        garment={selectedResaleGarment}
        userProfile={userProfile}
        onConfirmList={handleConfirmListResale}
      />

      <AddGarmentModal
        isOpen={isAddGarmentOpen || !!editingGarment}
        editing={editingGarment}
        onDelete={handleDeleteGarment}
        onClose={() => { setIsAddGarmentOpen(false); setCameraFile(null); setEditingGarment(null); }}
        initialFile={cameraFile}
        userProfile={userProfile}
        onSaveGarment={handleAddNewGarment}
        wardrobe={user.wardrobe}
      />

      {showAddSheet && (
        <AddSheet
          onClose={() => setShowAddSheet(false)}
          onAddToCloset={() => { setShowAddSheet(false); setIsAddGarmentOpen(true); }}
          onCameraPhoto={(f) => { setShowAddSheet(false); setCameraFile(f); setIsAddGarmentOpen(true); }}
          onScanQr={() => { setShowAddSheet(false); setShowScan(true); }}
        />
      )}
      {showTwinEditor && (
        <TwinEditor
          photoUrl={hasTwin ? digitalTwin.photoUrl : ''}
          sizes={user.fit ? {
            gender: userProfile.gender === 'men' ? 'men' : 'women',
            heightCm: Math.round(userProfile.heightInches * 2.54),
            topSize: profileSizeFor(userProfile, 'tops') || 'M',
            bottomSize: profileSizeFor(userProfile, 'bottoms') || 'M',
          } : {}}
          onSavePhoto={handleSaveTwinPhoto}
          onSaveSizes={handleSaveTwinSizes}
          onClose={() => setShowTwinEditor(false)}
        />
      )}
      {showScan && <ScanQr onClose={() => setShowScan(false)} onResult={handleQrResult} />}

      {showSetup && (
        <FitiSetup name={userProfile.name} saving={setupSaving} error={setupError} onFinish={handleFinishSetup} onSkip={() => { setShowSetup(false); setPendingCover(null); }} />
      )}

      <SavedLookSheet look={openLook} onClose={() => setOpenLook(null)} onDelete={handleDeleteLook} />

      {roleSetup && <RoleSetupModal kind={roleSetup} onClose={() => setRoleSetup(null)} onDone={showToast} />}

      {/* Share dialog: tracked link for this try-on */}
      {shareCover && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[rgba(10,10,12,.45)] sm:p-4" onClick={() => setShareCover(null)}>
          <div onClick={(e) => e.stopPropagation()} className="relative w-full sm:max-w-md bg-white rounded-t-[22px] sm:rounded-[24px] p-5 shadow-2xl text-zinc-800 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-black/5 pb-3 mb-3">
              <div className="flex items-center gap-2">
                <Tag className="w-5 h-5 text-fiti-acc" />
                <h3 className="text-lg font-serif-editorial text-zinc-900">Share this look</h3>
              </div>
              <button onClick={() => setShareCover(null)} className="p-2 text-zinc-500 hover:text-zinc-900" aria-label="Close">✕</button>
            </div>

            <div className="flex flex-col items-center text-center">
              <ShareCoverImage
                onToast={showToast}
                cover={{
                  imageUrl: shareCover.cover.coverImageUrl || shareCover.cover.garment.imageUrl,
                  shopName: shareCover.cover.sellerName || shareCover.cover.masthead || shareCover.cover.garment.brand,
                  title: shareCover.cover.garment.title,
                  price: money(shareCover.cover.garment.price),
                  creatorName: (shareCover.cover as any).creatorName,
                  link: shareCover.link,
                }}
              />
              <h4 className="font-semibold text-zinc-900 mt-3 text-sm">{shareCover.cover.garment.title}</h4>
              <p className="text-xs text-zinc-500 mt-0.5">{shareCover.cover.garment.brand} · {money(shareCover.cover.garment.price)}</p>

              {isAffiliate ? (
                <div className="mt-3 p-3 bg-fiti-acc/10 border border-fiti-acc/20 rounded-xl w-full text-xs">
                  <span className="text-fiti-acc font-bold block mb-1">You earn {pct(shareCover.cover.affiliateCommissionRate ?? 0.1)} when someone buys through this link</span>
                  <span className="text-xl font-bold font-mono text-zinc-900">+{money(shareCover.cover.garment.price * (shareCover.cover.affiliateCommissionRate ?? 0.1))}</span>
                </div>
              ) : (
                <div className="mt-3 p-3 bg-white border border-black/5 rounded-xl w-full text-xs text-zinc-700">
                  You can share this link, but you will not earn from it.
                  <button
                    onClick={() => {
                      setShareCover(null);
                      setRoleSetup('affiliate');
                    }}
                    className="mt-2 w-full py-2.5 rounded-lg bg-fiti-acc text-white font-bold"
                  >
                    Register as a reseller to earn
                  </button>
                </div>
              )}

              <input readOnly value={shareCover.link} onFocus={(e) => e.currentTarget.select()} className="mt-3 w-full bg-zinc-100 border border-black/5 rounded-xl px-3 py-2.5 text-xs text-zinc-700 font-mono" />

              <div className="mt-3 flex gap-2 w-full">
                <button
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(shareCover.link);
                      showToast('Link copied.');
                    } catch {
                      showToast('Press and hold the link above to copy it.');
                    }
                  }}
                  className="flex-1 py-3 rounded-xl bg-zinc-100 hover:bg-white/20 border border-black/5 text-xs font-semibold text-zinc-900 flex items-center justify-center gap-1.5"
                >
                  <Copy className="w-4 h-4" /> Copy link
                </button>
                {typeof navigator !== 'undefined' && 'share' in navigator && (
                  <button
                    onClick={() => navigator.share({ title: shareCover.cover.garment.title, url: shareCover.link }).catch(() => undefined)}
                    className="flex-1 py-3 rounded-xl bg-fiti-acc text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                  >
                    <Share2 className="w-4 h-4" /> Share
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
