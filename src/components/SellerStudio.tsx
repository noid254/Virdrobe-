import React, { useCallback, useEffect, useState } from 'react';
import { AccountUser } from '../types/account';
import { MagazineCover } from '../types/schema';
import { api, money, pct } from '../lib/api';
import { makeBasicCover } from '../lib/covers';
import { useAuth } from '../auth/AuthContext';
import { CoverGenerator } from './CoverGenerator';
import { StoreQrCard } from './StoreQrCard';
import { Coins, Loader2, PackageCheck, Sparkles, Store, TrendingUp, Wallet } from 'lucide-react';
import { SIZES, SizeLabel, rangeForSizeRun } from '../lib/sizes';
import { ListingLocation, ListingPhotoPicker, ListingTags, PhotoChoice } from './ListingPhotoPicker';

interface Dash {
  ledger: { balance: number; totalTryOnsServed: number; costPerTryOnUsd: number; transactions: any[] };
  performance: {
    orders: number;
    pendingOrders: number;
    revenue: number;
    commissionsOwed: number;
    conversionRate: number;
    activeListings: number;
    topGarments: { id: string; title: string; orders: number; revenue: number }[];
  };
  orders: any[];
  listings: { id: string; title: string; price: number; imageUrl: string; inStock: boolean; sponsored: boolean; commissionRate: number }[];
  defaultCommissionRate: number;
}

const inputCls = 'w-full bg-white border border-black/10 rounded-xl px-3 py-2.5 text-base sm:text-sm text-zinc-900 placeholder:text-zinc-600 focus:outline-none focus:border-[#b8895c]';

const Stat: React.FC<{ label: string; value: string; sub?: string; accent?: string; icon: React.ElementType }> = ({ label, value, sub, accent = 'text-zinc-900', icon: Icon }) => (
  <div className="bg-white/70 border border-black/5 rounded-2xl p-4">
    <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-zinc-500">
      <span>{label}</span>
      <Icon className="w-4 h-4" />
    </div>
    <p className={`text-2xl font-black font-serif-editorial mt-1 ${accent}`}>{value}</p>
    {sub && <p className="text-[11px] text-zinc-500 mt-0.5">{sub}</p>}
  </div>
);

const blankItem: any = {
  sizeRun: [] as string[], unisex: false, worn: false,
  title: '', brand: '', category: 'tops', color: '', fabric: '', price: '', imageUrl: '', labelSize: '',
  chestMin: '', chestMax: '', waistMin: '', waistMax: '', hipsMin: '', hipsMax: '', commission: '', tags: [] as string[],
};

export const SellerStudio: React.FC<{ user: AccountUser; onToast: (m: string) => void; onFeedChanged: () => void }> = ({ user, onToast, onFeedChanged }) => {
  const { setUser } = useAuth();
  const [d, setD] = useState<Dash | null>(null);
  const [tab, setTab] = useState<'overview' | 'items' | 'orders' | 'cover'>('overview');
  const [error, setError] = useState('');
  const [item, setItem] = useState(blankItem);
  const [busy, setBusy] = useState(false);
  const [photo, setPhoto] = useState<PhotoChoice | null>(null);
  const [pasteLink, setPasteLink] = useState(false);
  const [area, setArea] = useState(user.seller?.area || user.seller?.city || '');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(
    user.seller?.lat != null && user.seller?.lng != null ? { lat: user.seller.lat, lng: user.seller.lng } : null
  );
  const [pinTouched, setPinTouched] = useState(false);

  // Fill only the fields the seller has not typed yet.
  const applyTags = (t: ListingTags) =>
    setItem((cur: any) => ({
      ...cur,
      title: cur.title || t.title,
      category: t.category || cur.category,
      color: cur.color || t.color,
      fabric: cur.fabric || t.fabric,
      labelSize: cur.labelSize || t.labelSize,
      sizeRun: cur.sizeRun.length ? cur.sizeRun : t.sizeRun,
      tags: t.tags,
    }));

  const load = useCallback(async () => {
    try {
      const data = await api<Dash>('/api/seller/dashboard');
      setD(data);
      // keep the navbar token pill in sync
      setUser({ ...user, seller: user.seller ? { ...user.seller, tokenBalance: data.ledger.balance } : null });
    } catch (e: any) {
      setError(e.message);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      onToast(ok);
      await load();
      onFeedChanged();
    } catch (e: any) {
      onToast(e.message);
    } finally {
      setBusy(false);
    }
  };

  const num = (v: string) => parseFloat(v);
  const addItem = (e: React.FormEvent) => {
    e.preventDefault();
    const imageUrl = pasteLink ? item.imageUrl.trim() : photo?.imageUrl || '';
    if (!imageUrl) {
      onToast('Take or upload a photo of the item first.');
      return;
    }
    const run: SizeLabel[] = SIZES.filter((s) => item.sizeRun.includes(s));
    const m = run.length
      ? { ...rangeForSizeRun(run), labelSize: run.length > 1 ? `${run[0]}–${run[run.length - 1]}` : run[0] }
      : {
          chestMin: num(item.chestMin), chestMax: num(item.chestMax),
          waistMin: num(item.waistMin), waistMax: num(item.waistMax),
          hipsMin: num(item.hipsMin), hipsMax: num(item.hipsMax),
          labelSize: item.labelSize || 'One size',
        };
    if (Object.values(m).some((v) => typeof v === 'number' && Number.isNaN(v))) {
      onToast('Fill in all chest, waist and hips measurements (inches) so the fit engine can match shoppers.');
      return;
    }
    const garment: any = {
      title: item.title, brand: item.brand || user.seller!.shopName, category: item.category,
      color: item.color, fabric: item.fabric, condition: 'new_with_tags', fitType: 'regular',
      price: num(item.price), originalRetailPrice: num(item.price), imageUrl,
      photoSource: !pasteLink && photo?.source === 'ai_render' ? 'ai_render' : 'photo',
      realPhotoUrl: !pasteLink && photo?.source === 'ai_render' ? photo.realPhotoUrl : undefined,
      measurements: m, sizeRun: run.length ? run : undefined, unisex: !!item.unisex,
      photoKind: item.worn && !(photo?.source === 'ai_render' && !pasteLink) ? 'model' : 'flat-lay',
      tags: Array.isArray(item.tags) ? item.tags : [], inStock: true, sellerBoutiqueType: 'independent_label',
    };
    const location = {
      area: area.trim(),
      ...(pin ? { lat: pin.lat, lng: pin.lng } : {}),
      ...(pinTouched && !pin ? { clearPosition: true } : {}),
    };
    act(
      () =>
        api('/api/seller/listings', {
          body: {
            garment,
            cover: makeBasicCover(garment, user.seller!.shopName),
            commissionRate: item.commission ? num(item.commission) / 100 : undefined,
            location,
          },
        }).then(() => {
          setItem(blankItem);
          setPhoto(null);
          setPinTouched(false);
          setUser({ ...user, seller: user.seller ? { ...user.seller, area: location.area, lat: pin?.lat, lng: pin?.lng } : null });
        }),
      'Item published to Discover.'
    );
  };

  const publishCover = async (cover: MagazineCover) => {
    await act(
      () => api('/api/seller/listings', { body: { garment: cover.garment, cover, commissionRate: undefined } }),
      'Cover published to Discover.'
    );
    setTab('items');
  };

  if (error) return <p className="text-center text-[#8a6038] py-16">{error}</p>;
  if (!d) return <div className="flex justify-center py-24 text-zinc-500"><Loader2 className="w-6 h-6 animate-spin" /></div>;

  const tabs = [
    ['overview', 'Overview'], ['items', `Items (${d.listings.length})`],
    ['orders', `Orders${d.performance.pendingOrders ? ` (${d.performance.pendingOrders})` : ''}`], ['cover', 'AI cover'],
  ] as const;

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-purple-500/10 border border-purple-500/30 text-purple-700 text-[11px] mb-1.5">
            <Store className="w-3.5 h-3.5" /> Private seller studio
          </p>
          <h1 className="text-2xl font-serif-editorial text-zinc-900 truncate">{user.seller!.shopName}</h1>
          <p className="text-xs text-zinc-500">Balances and performance are only visible to you.</p>
        </div>
        <a href={`#/u/${user.handle}`} className="shrink-0 text-xs px-3 py-2 rounded-full bg-zinc-100 border border-black/10 text-zinc-900">Public shop</a>
      </div>

      <div className="flex gap-1 bg-white border border-black/5 rounded-xl p-1 text-sm mb-5 overflow-x-auto">
        {tabs.map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} className={`flex-1 whitespace-nowrap px-3 py-2 rounded-lg font-medium ${tab === id ? 'bg-black text-white' : 'text-zinc-500'}`}>{label}</button>
        ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-4">
          <StoreQrCard handle={user.handle} shopName={user.seller!.shopName} onToast={onToast} />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Stat label="Try-on tokens" value={String(d.ledger.balance)} sub="1 used per shopper try-on" accent="text-amber-700" icon={Coins} />
            <Stat label="Try-ons served" value={String(d.ledger.totalTryOnsServed)} icon={TrendingUp} />
            <Stat label="Orders" value={String(d.performance.orders)} sub={`${d.performance.conversionRate}% of try-ons`} icon={PackageCheck} />
            <Stat label="Sales" value={money(d.performance.revenue)} sub={`${money(d.performance.commissionsOwed)} owed to resellers`} icon={Wallet} />
          </div>

          <div className="bg-white/70 border border-black/5 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-zinc-900 mb-1">Get try-on credits</h2>
            <p className="text-[11px] text-zinc-500 mb-3">
              1 credit = 1 shopper try-on (KES 10). Without credits your catalogue is still visible when someone scans your QR,
              but shoppers cannot try items on and you do not appear in Discover.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center">
              {[
                { n: 50, kes: '500' },
                { n: 100, kes: '1,000' },
                { n: 250, kes: '2,500' },
              ].map((p) => (
                <div key={p.n} className="py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30">
                  <div className="text-sm font-semibold text-amber-700">{p.n} credits</div>
                  <div className="text-[11px] text-zinc-500">KES {p.kes}</div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-zinc-500 mt-3">
              Pay by M-Pesa, then send us the M-Pesa code
              {(import.meta as any).env?.VITE_SUPPORT_WHATSAPP ? (
                <>
                  {' '}on{' '}
                  <a className="text-amber-700 underline" href={`https://wa.me/${(import.meta as any).env.VITE_SUPPORT_WHATSAPP}`}>WhatsApp</a>
                </>
              ) : null}
              . Credits are added within the hour. Automatic top-up is coming soon.
            </p>
          </div>

          {d.performance.topGarments.length > 0 && (
            <div className="bg-white/70 border border-black/5 rounded-2xl p-4">
              <h2 className="text-sm font-semibold text-zinc-900 mb-2">Best sellers</h2>
              {d.performance.topGarments.map((g) => (
                <div key={g.id} className="flex justify-between text-sm py-1.5 border-t border-black/5 first:border-0">
                  <span className="text-zinc-700 truncate pr-3">{g.title}</span>
                  <span className="text-zinc-500 shrink-0">{g.orders} · {money(g.revenue)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="bg-white/70 border border-black/5 rounded-2xl p-4">
            <h2 className="text-sm font-semibold text-zinc-900 mb-2">Token activity</h2>
            {d.ledger.transactions.length === 0 && <p className="text-sm text-zinc-500">No activity yet.</p>}
            {d.ledger.transactions.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-3 text-xs py-2 border-t border-black/5 first:border-0">
                <div className="min-w-0">
                  <p className="text-zinc-700 truncate">{t.description}</p>
                  <p className="text-zinc-500">{new Date(t.createdAt).toLocaleString()}</p>
                </div>
                <span className={`font-mono font-bold ${t.amount < 0 ? 'text-[#8a6038]' : 'text-emerald-600'}`}>{t.amount > 0 ? `+${t.amount}` : t.amount}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'items' && (
        <div className="space-y-4">
          <form onSubmit={addItem} className="bg-white/70 border border-black/5 rounded-2xl p-4 space-y-3">
            <h2 className="text-sm font-semibold text-zinc-900">Add an item</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              {pasteLink ? (
                <input required className={`${inputCls} sm:col-span-2`} placeholder="Photo link (https://...)" value={item.imageUrl} onChange={(e) => setItem({ ...item, imageUrl: e.target.value })} />
              ) : (
                <ListingPhotoPicker value={photo} onChange={setPhoto} onTags={applyTags} onToast={onToast} />
              )}
              <button type="button" onClick={() => setPasteLink(!pasteLink)} className="sm:col-span-2 text-left text-[11px] text-zinc-500 underline">
                {pasteLink ? 'Use the camera instead' : 'Or paste a photo link'}
              </button>
              <input required className={inputCls} placeholder="Title" value={item.title} onChange={(e) => setItem({ ...item, title: e.target.value })} />
              <input className={inputCls} placeholder="Brand (optional)" value={item.brand} onChange={(e) => setItem({ ...item, brand: e.target.value })} />
              <select className={inputCls} value={item.category} onChange={(e) => setItem({ ...item, category: e.target.value })}>
                {['tops', 'bottoms', 'outerwear', 'dresses', 'shoes'].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input className={inputCls} placeholder="Colour" value={item.color} onChange={(e) => setItem({ ...item, color: e.target.value })} />
              <input className={inputCls} placeholder="Fabric" value={item.fabric} onChange={(e) => setItem({ ...item, fabric: e.target.value })} />
              <input required className={inputCls} type="number" inputMode="decimal" min="0" step="1" placeholder="Price (KES)" value={item.price} onChange={(e) => setItem({ ...item, price: e.target.value })} />
              <ListingLocation area={area} onArea={setArea} pin={pin} onPin={(p) => { setPin(p); setPinTouched(true); }} onToast={onToast} />
              <input className={inputCls} placeholder="Label size (e.g. M, UK 10)" value={item.labelSize} onChange={(e) => setItem({ ...item, labelSize: e.target.value })} />
              <input className={inputCls} type="number" inputMode="decimal" step="0.1" placeholder={`Commission % (default ${pct(d.defaultCommissionRate)})`} value={item.commission} onChange={(e) => setItem({ ...item, commission: e.target.value })} />
            </div>
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 items-center">
                <span className="text-[11px] text-zinc-500">Search tags:</span>
                {item.tags.map((t: string) => (
                  <button type="button" key={t} onClick={() => setItem({ ...item, tags: item.tags.filter((x: string) => x !== t) })} className="px-2.5 py-1 rounded-full bg-zinc-100 border border-black/10 text-[11px] text-zinc-700">
                    {t} ✕
                  </button>
                ))}
              </div>
            )}
            <label className="flex items-center gap-2 text-xs text-zinc-700">
              <input type="checkbox" checked={item.worn} onChange={(e) => setItem({ ...item, worn: e.target.checked })} /> A person is wearing it in the photo (leave unticked for hanger or flat photos)
            </label>
            <p className="text-[11px] text-zinc-500">Sold in several sizes (hoodie, tee, scarf)? Tick the sizes you stock. Shoppers whose size is ticked will see it; no measurements needed.</p>
            <div className="flex flex-wrap gap-1.5">
              {SIZES.map((sz) => {
                const on = item.sizeRun.includes(sz);
                return (
                  <button type="button" key={sz} onClick={() => setItem({ ...item, sizeRun: on ? item.sizeRun.filter((x: string) => x !== sz) : [...item.sizeRun, sz] })} className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border ${on ? 'bg-black text-white border-black' : 'bg-white text-zinc-700 border-black/10'}`}>{sz}</button>
                );
              })}
            </div>
            <label className="flex items-center gap-2 text-xs text-zinc-700">
              <input type="checkbox" checked={item.unisex} onChange={(e) => setItem({ ...item, unisex: e.target.checked })} /> Unisex: also show to people who have not set their sizes yet
            </label>
            {item.sizeRun.length === 0 && <p className="text-[11px] text-zinc-500">Otherwise, garment measurements in inches (min and max) so shoppers see only what fits them:</p>}
            <div className={`grid grid-cols-2 sm:grid-cols-3 gap-2 ${item.sizeRun.length ? 'hidden' : ''}`}>
              {(['chest', 'waist', 'hips'] as const).map((k) => (
                <React.Fragment key={k}>
                  <input required={!item.sizeRun.length} className={inputCls} type="number" inputMode="decimal" step="0.1" placeholder={`${k} min`} value={(item as any)[`${k}Min`]} onChange={(e) => setItem({ ...item, [`${k}Min`]: e.target.value })} />
                  <input required={!item.sizeRun.length} className={inputCls} type="number" inputMode="decimal" step="0.1" placeholder={`${k} max`} value={(item as any)[`${k}Max`]} onChange={(e) => setItem({ ...item, [`${k}Max`]: e.target.value })} />
                </React.Fragment>
              ))}
            </div>
            <button disabled={busy} className="w-full py-3 rounded-xl bg-gradient-to-r from-[#b8895c] to-amber-500 text-white font-semibold text-sm disabled:opacity-60">Publish item</button>
          </form>

          {d.listings.length === 0 && <p className="text-sm text-zinc-500 text-center py-6">No items yet. Add your first item above.</p>}
          {d.listings.map((l) => (
            <div key={l.id} className="flex gap-3 bg-white/70 border border-black/5 rounded-2xl p-3">
              <img src={l.imageUrl} alt="" className="w-16 h-20 sm:w-20 sm:h-24 rounded-lg object-cover bg-white shrink-0" referrerPolicy="no-referrer" />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-900 font-semibold truncate">{l.title}</p>
                <p className="text-xs text-zinc-500">{money(l.price)} · reseller earns {pct(l.commissionRate)}</p>
                <button
                  disabled={busy}
                  onClick={() => act(() => api(`/api/seller/listings/${l.id}`, { method: 'PATCH', body: { inStock: !l.inStock } }), l.inStock ? 'Marked out of stock. Reseller shops hide it.' : 'Back in stock.')}
                  className={`mt-2 px-3 py-1.5 rounded-full text-xs font-semibold ${l.inStock ? 'bg-emerald-500/15 text-emerald-700 border border-emerald-500/30' : 'bg-[#b8895c]/15 text-[#8a6038] border border-[#b8895c]/30'}`}
                >
                  {l.inStock ? 'In stock · tap to mark sold out' : 'Sold out · tap to restock'}
                </button>
                {l.inStock && (
                  <button
                    disabled={busy}
                    onClick={() => act(() => api(`/api/seller/listings/${l.id}`, { method: 'PATCH', body: { sponsored: !l.sponsored } }), l.sponsored ? 'No longer featured on Home.' : 'Featured on Home for shoppers it fits. Each new look it appears in costs 2 credits (1 try-on + 1 placement).')}
                    className={`mt-2 ml-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${l.sponsored ? 'bg-black text-white border-black' : 'bg-white text-zinc-700 border-black/10'}`}
                  >
                    {l.sponsored ? 'Featured on Home · tap to stop' : 'Feature on Home'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'orders' && (
        <div className="space-y-2">
          {d.orders.length === 0 && <p className="text-sm text-zinc-500 text-center py-10">No orders yet.</p>}
          {d.orders.map((o) => (
            <div key={o.id} className="bg-white/70 border border-black/5 rounded-2xl p-3 flex items-center gap-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm text-zinc-900 font-semibold truncate">{o.garmentTitle}</p>
                <p className="text-xs text-zinc-500">{money(o.orderTotal)} · {o.shopperCity} · {new Date(o.timestamp).toLocaleDateString()}</p>
                {o.hasAffiliate && <p className="text-[11px] text-amber-700">Reseller commission {money(o.commissionEarned)} ({pct(o.commissionRate)})</p>}
              </div>
              {o.status === 'pending' ? (
                <button disabled={busy} onClick={() => act(() => api(`/api/seller/orders/${o.id}/confirm`, { body: {} }), 'Order confirmed.')} className="shrink-0 px-3 py-2 rounded-xl bg-emerald-500 text-black text-xs font-bold">Confirm paid</button>
              ) : (
                <span className="shrink-0 text-xs text-emerald-700">Confirmed</span>
              )}
            </div>
          ))}
        </div>
      )}

      {tab === 'cover' && (
        <CoverGenerator sellerId={user.id} defaultBoutiqueName={user.seller!.shopName.toUpperCase()} commissionRate={d.defaultCommissionRate} onPublishNewSellerCover={publishCover} />
      )}
    </div>
  );
};
