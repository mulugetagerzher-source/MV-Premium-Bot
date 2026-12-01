'use client';

export const dynamic = 'force-dynamic';

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  Bot,
  CreditCard,
  Megaphone,
  MessageSquare,
  Radio,
  RefreshCw,
  Search,
  Users,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import WindowControls from '../components/WindowControls';
import AdminComposer, { ComposerMode } from '../components/AdminComposer';
import IntroSplash from '../components/IntroSplash';

interface User {
  user_id: number;
  username?: string;
  full_name?: string;
  phone?: string;
  start_date?: string;
  expiry_date?: string;
  is_vip: number;
}

interface Payment {
  id: number;
  user_id: number;
  payer_name: string;
  phone: string;
  transaction_id: string;
  amount: number;
  bank?: string;
  status: 'approved' | 'pending' | 'rejected';
  created_at: string;
}

type AdminTab = 'payments' | 'users' | ComposerMode;
type WindowState = 'open' | 'minimized' | 'closed';

export default function AdminDashboardPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [channelCount, setChannelCount] = useState<number>(49);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('payments');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionLoadingId, setActionLoadingId] = useState<string | number | null>(null);
  const [prefilledUserId, setPrefilledUserId] = useState<string>('');

  // Window controls & entrance animation state (matches — ❐ × in top-right)
  const [windowState, setWindowState] = useState<WindowState>('open');
  const [isMaximized, setIsMaximized] = useState<boolean>(true);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showIntro, setShowIntro] = useState<boolean>(true);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  const fetchData = async () => {
    setLoading(true);
    try {
      const [usersRes, paymentsRes] = await Promise.all([
        supabase.from('users').select('*').order('user_id', { ascending: false }),
        supabase.from('payments').select('*').order('created_at', { ascending: false }),
      ]);

      if (usersRes.data) setUsers(usersRes.data as User[]);
      if (paymentsRes.data) setPayments(paymentsRes.data as Payment[]);
    } catch (err) {
      console.error('Error fetching data from Supabase:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    // Fetch live channel count from admin API
    fetch('/api/admin/send')
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && typeof d.channelCount === 'number') {
          setChannelCount(d.channelCount);
        }
      })
      .catch(() => {});

    // Initialize Telegram Mini App if opened inside Telegram
    const tgApp = (window as any)?.Telegram?.WebApp;
    if (tgApp) {
      try {
        tgApp.ready();
        tgApp.expand();
      } catch {}
    }

    // Realtime Postgres Sync
    const channel = supabase
      .channel('schema-changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'payments' }, () => {
        fetchData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'users' }, () => {
        fetchData();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const stats = useMemo(() => {
    const totalRevenue = payments.reduce((acc, p) => acc + (Number(p.amount) || 0), 0);
    const activeVips = users.filter((u) => u.is_vip === 1).length;

    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const expiringSoon = users.filter((u) => {
      if (!u.expiry_date || u.is_vip !== 1) return false;
      const exp = new Date(u.expiry_date);
      return exp > now && exp <= tomorrow;
    }).length;

    return {
      totalRevenue,
      activeVips,
      expiringSoon,
      totalUsers: users.length,
    };
  }, [payments, users]);

  const handleToggleVip = async (user: User) => {
    setActionLoadingId(user.user_id);
    const newStatus = user.is_vip === 1 ? 0 : 1;
    const nowStr = new Date().toISOString();
    const expiryStr = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const payload =
      newStatus === 1
        ? { is_vip: 1, start_date: nowStr, expiry_date: expiryStr }
        : { is_vip: 0 };

    await supabase.from('users').update(payload).eq('user_id', user.user_id);
    await fetchData();
    setActionLoadingId(null);
  };

  const handleUpdatePaymentStatus = async (
    paymentId: number,
    status: 'approved' | 'rejected'
  ) => {
    setActionLoadingId(paymentId);
    await supabase.from('payments').update({ status }).eq('id', paymentId);
    await fetchData();
    setActionLoadingId(null);
  };

  const handleSyncWebhook = async () => {
    try {
      const res = await fetch('/api/telegram/setup');
      const json = await res.json();
      if (json.ok) {
        setStatusNotice({
          ok: true,
          text: `Telegram Webhook Connected (@${json.bot})`,
        });
      } else {
        setStatusNotice({
          ok: false,
          text: `Webhook setup issue: ${json.error || 'Unknown error'}`,
        });
      }
    } catch (e: any) {
      setStatusNotice({
        ok: false,
        text: `Error connecting webhook: ${e.message}`,
      });
    }
    setTimeout(() => setStatusNotice(null), 5000);
  };

  const handleToggleMaximize = async () => {
    const next = !isMaximized;
    setIsMaximized(next);

    const tgApp = (window as any)?.Telegram?.WebApp;
    if (tgApp && next) {
      try {
        tgApp.expand();
      } catch {}
    }

    try {
      if (next && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      } else if (!next && document.fullscreenElement && document.exitFullscreen) {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen API may be blocked in embedded webviews; layout width still toggles cleanly
    }
  };

  const handleCloseWindow = () => {
    const tgApp = (window as any)?.Telegram?.WebApp;
    if (tgApp && tgApp.initData) {
      try {
        tgApp.close();
        return;
      } catch {}
    }
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
    setWindowState('closed');
  };

  const openDirectMessage = (uid: number) => {
    setPrefilledUserId(String(uid));
    setActiveTab('message_user');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const userMap = useMemo(() => {
    const map = new Map<number, User>();
    for (const u of users) {
      map.set(u.user_id, u);
    }
    return map;
  }, [users]);

  const formatDate = (val?: string | null) => {
    if (!val) return '-';
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return val;
      return d.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return val;
    }
  };

  const filteredPayments = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return payments.filter((p) => {
      const u = userMap.get(p.user_id);
      return (
        (p.transaction_id || '').toLowerCase().includes(q) ||
        (p.payer_name || '').toLowerCase().includes(q) ||
        (p.phone || '').toLowerCase().includes(q) ||
        (p.bank || '').toLowerCase().includes(q) ||
        String(p.user_id).includes(q) ||
        (u?.full_name || '').toLowerCase().includes(q) ||
        (u?.username || '').toLowerCase().includes(q) ||
        (u?.phone || '').toLowerCase().includes(q)
      );
    });
  }, [payments, userMap, searchQuery]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return users.filter(
      (u) =>
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        String(u.user_id).includes(q)
    );
  }, [users, searchQuery]);

  const navItems: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'payments',
      label: 'Transactions',
      shortLabel: 'Payments',
      icon: CreditCard,
      badge: payments.length,
    },
    {
      id: 'users',
      label: 'VIP Subscribers',
      shortLabel: 'Users',
      icon: Users,
      badge: users.length,
    },
    {
      id: 'post_bot',
      label: 'Post to Bot',
      shortLabel: 'Post Bot',
      icon: Bot,
    },
    {
      id: 'post_channels',
      label: 'Post to VIP Channels',
      shortLabel: 'Channels',
      icon: Radio,
      badge: channelCount,
    },
    {
      id: 'message_all',
      label: 'Msg All Users',
      shortLabel: 'Msg All',
      icon: Megaphone,
    },
    {
      id: 'message_user',
      label: 'Msg by User ID',
      shortLabel: 'Msg ID',
      icon: MessageSquare,
    },
  ];

  // Closed window view
  if (windowState === 'closed') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-2xl bg-slate-900 border border-slate-800 p-6 text-center space-y-4 shadow-2xl">
          <img
            src="/logo.jpg"
            alt="Wonde VIP Logo"
            className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-amber-500/60 shadow-lg"
          />
          <div className="text-xl font-black bg-gradient-to-r from-amber-400 to-amber-500 bg-clip-text text-transparent">
            WONDE VIP ADMIN
          </div>
          <p className="text-sm text-slate-400">
            የአድሚን ገጹ ተዘግቷል። እንደገና ለመክፈት ከታች ያለውን ቁልፍ ይጫኑ።
          </p>
          <button
            type="button"
            onClick={() => setWindowState('open')}
            className="w-full py-2.5 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-sm transition"
          >
            Reopen Dashboard
          </button>
        </div>
      </div>
    );
  }

  // Minimized compact dock view
  if (windowState === 'minimized') {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 p-4 flex items-start justify-center">
        <div className="w-full max-w-2xl rounded-2xl bg-slate-900/95 border border-slate-800 px-4 py-3 flex items-center justify-between gap-3 shadow-2xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.jpg"
              alt="Wonde VIP"
              className="w-7 h-7 rounded-full object-cover border border-amber-500/60 shrink-0"
            />
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="font-black text-sm bg-gradient-to-r from-amber-400 to-amber-500 bg-clip-text text-transparent truncate">
              WONDE VIP ADMIN
            </span>
            <span className="hidden sm:inline text-xs text-slate-400">
              • Minimized ({stats.activeVips} Active VIPs)
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setWindowState('open')}
              className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition"
            >
              Restore
            </button>
            <WindowControls
              isMaximized={isMaximized}
              onMinimize={() => setWindowState('open')}
              onToggleMaximize={() => {
                setWindowState('open');
                handleToggleMaximize();
              }}
              onClose={handleCloseWindow}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 overflow-x-hidden pb-24 md:pb-10 font-sans">
      {showIntro && <IntroSplash onComplete={handleIntroComplete} />}

      {/* Top Bar with Window Controls (— ❐ ×) */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/90 animate-wonde-enter">
        <div
          className={`mx-auto px-3 sm:px-6 lg:px-8 py-3 flex flex-col gap-3 ${
            isMaximized ? 'max-w-full' : 'max-w-6xl'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            {/* Brand & Badges */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <img
                src="/logo.jpg"
                alt="Wonde VIP Logo"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-cover border border-amber-500/70 shadow-md shrink-0"
              />
              <span className="text-lg sm:text-2xl font-black bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-500 bg-clip-text text-transparent truncate">
                WONDE VIP ADMIN
              </span>
              <span className="hidden sm:inline-flex px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shrink-0">
                Supabase Realtime
              </span>
              <span className="hidden lg:inline-flex px-2.5 py-0.5 text-[11px] font-semibold rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20 shrink-0">
                Vercel Serverless Bot
              </span>
            </div>

            {/* Action Buttons + Window Controls (— ❐ ×) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleSyncWebhook}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-sky-600/20 hover:bg-sky-600/30 transition border border-sky-500/30 text-sky-300"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>Sync Webhook</span>
              </button>
              <button
                type="button"
                onClick={fetchData}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 transition border border-slate-800 text-slate-200"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Refresh</span>
              </button>

              {/* Window Controls matching screenshot: —  ❐  × */}
              <WindowControls
                isMaximized={isMaximized}
                onMinimize={() => setWindowState('minimized')}
                onToggleMaximize={handleToggleMaximize}
                onClose={handleCloseWindow}
              />
            </div>
          </div>

          {/* Mobile Quick Actions Row */}
          <div className="flex sm:hidden items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                Realtime
              </span>
              <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-sky-500/10 text-sky-400 border border-sky-500/20">
                Bot Active
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSyncWebhook}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-sky-600/20 border border-sky-500/30 text-sky-300"
              >
                <Zap className="w-3 h-3" />
                Webhook
              </button>
              <button
                type="button"
                onClick={fetchData}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-slate-900 border border-slate-800 text-slate-200"
              >
                <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main
        className={`mx-auto px-3 sm:px-6 lg:px-8 pt-5 sm:pt-7 space-y-6 ${
          isMaximized ? 'max-w-full' : 'max-w-6xl'
        }`}
      >
        {/* Status Toast */}
        {statusNotice && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 ${
              statusNotice.ok
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            <span>{statusNotice.text}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="text-xs opacity-75 hover:opacity-100"
            >
              ✕
            </button>
          </div>
        )}

        {/* Stats Grid (2x2 on mobile, 4x1 on lg desktop) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div
            className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 shadow-lg animate-wonde-enter"
            style={{ animationDelay: '70ms' }}
          >
            <span className="text-[10px] sm:text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Total Revenue
            </span>
            <div className="text-lg sm:text-2xl font-bold mt-1.5 text-emerald-400">
              {stats.totalRevenue.toLocaleString()}{' '}
              <span className="text-[10px] sm:text-xs font-normal text-slate-400">ETB</span>
            </div>
            <span className="text-[11px] text-slate-500 mt-1 hidden sm:block">
              From verified bank payments
            </span>
          </div>

          <div
            className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 shadow-lg animate-wonde-enter"
            style={{ animationDelay: '140ms' }}
          >
            <span className="text-[10px] sm:text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Active VIPs
            </span>
            <div className="text-lg sm:text-2xl font-bold mt-1.5 text-amber-400">
              {stats.activeVips}{' '}
              <span className="text-[10px] sm:text-xs font-normal text-slate-400">Members</span>
            </div>
            <span className="text-[11px] text-slate-500 mt-1 hidden sm:block">
              Active in {channelCount} channels
            </span>
          </div>

          <div
            className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 shadow-lg animate-wonde-enter"
            style={{ animationDelay: '210ms' }}
          >
            <span className="text-[10px] sm:text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Expiring 24h
            </span>
            <div className="text-lg sm:text-2xl font-bold mt-1.5 text-rose-400">
              {stats.expiringSoon}{' '}
              <span className="text-[10px] sm:text-xs font-normal text-slate-400">Users</span>
            </div>
            <span className="text-[11px] text-slate-500 mt-1 hidden sm:block">
              Scheduled for auto-ban
            </span>
          </div>

          <div
            className="p-3.5 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 shadow-lg animate-wonde-enter"
            style={{ animationDelay: '280ms' }}
          >
            <span className="text-[10px] sm:text-xs uppercase tracking-wider text-slate-400 font-semibold">
              Total Registered
            </span>
            <div className="text-lg sm:text-2xl font-bold mt-1.5 text-sky-400">
              {stats.totalUsers}
            </div>
            <span className="text-[11px] text-slate-500 mt-1 hidden sm:block">
              All registered bot users
            </span>
          </div>
        </div>

        {/* Navigation Tabs + Search Bar */}
        <div
          className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 animate-wonde-enter"
          style={{ animationDelay: '340ms' }}
        >
          {/* Desktop & Tablet Tab Bar */}
          <div className="hidden md:flex flex-wrap items-center gap-1.5 bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
            {navItems.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-xl transition ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                        isActive
                          ? 'bg-slate-950/20 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Mobile Top Quick Grid */}
          <div className="grid grid-cols-3 gap-1.5 md:hidden bg-slate-900 p-1.5 rounded-2xl border border-slate-800">
            {navItems.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[11px] font-semibold transition ${
                    isActive
                      ? 'bg-amber-500 text-slate-950 shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="truncate max-w-full">{tab.shortLabel}</span>
                </button>
              );
            })}
          </div>

          {(activeTab === 'payments' || activeTab === 'users') && (
            <div className="relative w-full xl:w-72">
              <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder={`Search ${
                  activeTab === 'payments' ? 'TID, phone, name...' : 'Name, phone, username...'
                }`}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 rounded-xl bg-slate-900 border border-slate-800 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          )}
        </div>

        {/* Active Section Body */}
        <div key={activeTab} className="animate-wonde-enter">
          {activeTab === 'post_bot' ||
          activeTab === 'post_channels' ||
          activeTab === 'message_all' ||
          activeTab === 'message_user' ? (
            <AdminComposer
              mode={activeTab}
              users={users}
              channelCount={channelCount}
              prefilledUserId={prefilledUserId}
            />
          ) : (
          <div className="rounded-2xl bg-slate-900/60 border border-slate-800 overflow-hidden shadow-2xl">
            {loading ? (
              <div className="p-12 text-center text-slate-500 text-sm animate-pulse">
                Syncing with Supabase Cloud...
              </div>
            ) : activeTab === 'payments' ? (
              <>
                {/* Desktop Payments Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-xs border-b border-slate-800">
                      <tr>
                        <th className="py-3.5 px-3 text-center">NO.</th>
                        <th className="py-3.5 px-4">Telegram name</th>
                        <th className="py-3.5 px-4">Username</th>
                        <th className="py-3.5 px-4">Phone Number</th>
                        <th className="py-3.5 px-4">User_ID</th>
                        <th className="py-3.5 px-4">Payer name</th>
                        <th className="py-3.5 px-4">Transaction ID</th>
                        <th className="py-3.5 px-4">Method</th>
                        <th className="py-3.5 px-4">Amount</th>
                        <th className="py-3.5 px-4">S/Date</th>
                        <th className="py-3.5 px-4">E/Date</th>
                        <th className="py-3.5 px-4">Exp</th>
                        <th className="py-3.5 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredPayments.length === 0 ? (
                        <tr>
                          <td colSpan={13} className="py-8 text-center text-slate-500">
                            No payments found.
                          </td>
                        </tr>
                      ) : (
                        filteredPayments.map((p, idx) => {
                          const u = userMap.get(p.user_id);
                          const phone =
                            u?.phone && u.phone !== 'None' && u.phone !== 'Not shared'
                              ? u.phone
                              : p.phone && p.phone !== 'None'
                              ? p.phone
                              : '-';
                          const sDate = formatDate(u?.start_date || p.created_at);

                          let targetExpiryDate: Date | null = null;
                          if (u?.expiry_date) {
                            const d = new Date(u.expiry_date);
                            if (!isNaN(d.getTime())) targetExpiryDate = d;
                          } else if (p.status === 'approved' && p.created_at) {
                            const start = new Date(p.created_at);
                            if (!isNaN(start.getTime())) {
                              targetExpiryDate = new Date(
                                start.getTime() + 30 * 24 * 60 * 60 * 1000
                              );
                            }
                          }

                          const eDate = targetExpiryDate
                            ? formatDate(targetExpiryDate.toISOString())
                            : '-';

                          let expBadge: React.ReactNode = '-';
                          if (targetExpiryDate) {
                            const diffMs = targetExpiryDate.getTime() - Date.now();
                            const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
                            expBadge =
                              daysLeft > 0 ? (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
                                  {daysLeft}d
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 whitespace-nowrap">
                                  Expired
                                </span>
                              );
                          } else if (p.status === 'approved') {
                            expBadge = (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
                                30d
                              </span>
                            );
                          } else if (p.status === 'rejected') {
                            expBadge = (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 whitespace-nowrap">
                                Rejected
                              </span>
                            );
                          } else {
                            expBadge = (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-500/10 text-yellow-400 border border-yellow-500/20 whitespace-nowrap">
                                Pending
                              </span>
                            );
                          }

                          return (
                            <tr key={p.id} className="hover:bg-slate-800/30 transition">
                              <td className="py-3.5 px-3 text-center font-mono text-slate-500 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="py-3.5 px-4 font-medium text-slate-200 whitespace-nowrap">
                                {u?.full_name || 'Anonymous'}
                              </td>
                              <td className="py-3.5 px-4 text-amber-400 font-mono whitespace-nowrap">
                                {u?.username && u.username !== 'No_username'
                                  ? `@${u.username}`
                                  : '-'}
                              </td>
                              <td className="py-3.5 px-4 text-slate-300 font-mono whitespace-nowrap">
                                {phone}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                                {p.user_id}
                              </td>
                              <td className="py-3.5 px-4 font-medium text-slate-200 whitespace-nowrap">
                                {p.payer_name || 'N/A'}
                              </td>
                              <td className="py-3.5 px-4 font-mono font-medium text-amber-300 whitespace-nowrap">
                                {p.transaction_id}
                              </td>
                              <td className="py-3.5 px-4 text-slate-300 whitespace-nowrap">
                                <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-xs font-semibold">
                                  {p.bank || 'Bank'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 font-bold text-emerald-400 whitespace-nowrap">
                                {p.amount} ETB
                              </td>
                              <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-xs">
                                {sDate}
                              </td>
                              <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-xs">
                                {eDate}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">{expBadge}</td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openDirectMessage(p.user_id)}
                                  title="Send Message to User"
                                  className="px-2 py-1 text-xs rounded bg-violet-600/20 hover:bg-violet-600/40 text-violet-300 border border-violet-500/30 mr-2 transition"
                                >
                                  ✉️
                                </button>
                                {p.status !== 'approved' && (
                                  <button
                                    disabled={actionLoadingId === p.id}
                                    onClick={() => handleUpdatePaymentStatus(p.id, 'approved')}
                                    className="px-2.5 py-1 text-xs rounded bg-emerald-600 hover:bg-emerald-500 font-semibold text-white mr-2 transition disabled:opacity-50"
                                  >
                                    Approve
                                  </button>
                                )}
                                {p.status !== 'rejected' && (
                                  <button
                                    disabled={actionLoadingId === p.id}
                                    onClick={() => handleUpdatePaymentStatus(p.id, 'rejected')}
                                    className="px-2.5 py-1 text-xs rounded bg-rose-900/60 hover:bg-rose-800 text-rose-200 transition disabled:opacity-50"
                                  >
                                    Reject
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Payments Card View */}
                <div className="md:hidden divide-y divide-slate-800/80">
                  {filteredPayments.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-sm">
                      No payments found.
                    </div>
                  ) : (
                    filteredPayments.map((p, idx) => {
                      const u = userMap.get(p.user_id);
                      const phone =
                        u?.phone && u.phone !== 'None' && u.phone !== 'Not shared'
                          ? u.phone
                          : p.phone && p.phone !== 'None'
                          ? p.phone
                          : '-';
                      const sDate = formatDate(u?.start_date || p.created_at);
                      const eDate = formatDate(u?.expiry_date);

                      return (
                        <div key={p.id} className="p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-slate-100 truncate">
                                #{idx + 1} • {u?.full_name || 'Anonymous'}
                              </div>
                              <div className="text-xs text-amber-400 font-mono">
                                {u?.username && u.username !== 'No_username'
                                  ? `@${u.username}`
                                  : `ID: ${p.user_id}`}
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-1">
                              <div className="text-sm font-black text-emerald-400">
                                {p.amount} ETB
                              </div>
                              <div className="flex items-center justify-end gap-1">
                                <span className="inline-block px-2 py-0.5 rounded bg-slate-800 border border-slate-700 text-[10px] font-semibold text-slate-300">
                                  {p.bank || 'Bank'}
                                </span>
                                <span
                                  className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                    p.status === 'approved'
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                      : p.status === 'rejected'
                                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                      : 'bg-yellow-500/15 text-yellow-300 border border-yellow-500/30'
                                  }`}
                                >
                                  {p.status}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                            <div>
                              <span className="text-slate-500 block text-[10px]">TID</span>
                              <span className="font-mono text-amber-300 break-all">
                                {p.transaction_id}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[10px]">Payer</span>
                              <span className="text-slate-200 truncate block">
                                {p.payer_name || 'N/A'}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[10px]">Phone / ID</span>
                              <span className="font-mono text-slate-300">
                                {phone !== '-' ? phone : p.user_id}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-500 block text-[10px]">Dates</span>
                              <span className="font-mono text-slate-400">
                                {sDate} → {eDate}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openDirectMessage(p.user_id)}
                              className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-200"
                            >
                              ✉️ Message
                            </button>
                            {p.status !== 'approved' && (
                              <button
                                disabled={actionLoadingId === p.id}
                                onClick={() => handleUpdatePaymentStatus(p.id, 'approved')}
                                className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-emerald-600 text-white disabled:opacity-50"
                              >
                                Approve
                              </button>
                            )}
                            {p.status !== 'rejected' && (
                              <button
                                disabled={actionLoadingId === p.id}
                                onClick={() => handleUpdatePaymentStatus(p.id, 'rejected')}
                                className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-rose-900/70 text-rose-200 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            ) : (
              <>
                {/* Desktop Users Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-slate-900/90 text-slate-400 uppercase tracking-wider text-xs border-b border-slate-800">
                      <tr>
                        <th className="py-3.5 px-3 text-center">NO.</th>
                        <th className="py-3.5 px-4">Telegram name</th>
                        <th className="py-3.5 px-4">Username</th>
                        <th className="py-3.5 px-4">Phone Number</th>
                        <th className="py-3.5 px-4">User_ID</th>
                        <th className="py-3.5 px-4">Status</th>
                        <th className="py-3.5 px-4">S/Date</th>
                        <th className="py-3.5 px-4">E/Date</th>
                        <th className="py-3.5 px-4">Exp</th>
                        <th className="py-3.5 px-4 text-right">VIP Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/60">
                      {filteredUsers.length === 0 ? (
                        <tr>
                          <td colSpan={10} className="py-8 text-center text-slate-500">
                            No users found.
                          </td>
                        </tr>
                      ) : (
                        filteredUsers.map((u, idx) => {
                          const sDate = formatDate(u.start_date);
                          const eDate = formatDate(u.expiry_date);

                          let expBadge: React.ReactNode = '-';
                          if (u.expiry_date) {
                            const expTime = new Date(u.expiry_date).getTime();
                            const daysLeft = Math.ceil(
                              (expTime - Date.now()) / (1000 * 60 * 60 * 24)
                            );
                            expBadge =
                              daysLeft > 0 ? (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
                                  {daysLeft}d
                                </span>
                              ) : (
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 whitespace-nowrap">
                                  Expired
                                </span>
                              );
                          } else if (u.is_vip === 1) {
                            expBadge = (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 whitespace-nowrap">
                                ⭐ VIP
                              </span>
                            );
                          } else {
                            expBadge = (
                              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-800 text-slate-400 border border-slate-700 whitespace-nowrap">
                                Regular
                              </span>
                            );
                          }

                          return (
                            <tr key={u.user_id} className="hover:bg-slate-800/30 transition">
                              <td className="py-3.5 px-3 text-center font-mono text-slate-500 font-semibold">
                                {idx + 1}
                              </td>
                              <td className="py-3.5 px-4 font-medium text-slate-200 whitespace-nowrap">
                                {u.full_name || 'Anonymous'}
                              </td>
                              <td className="py-3.5 px-4 text-amber-400 font-mono whitespace-nowrap">
                                {u.username && u.username !== 'No_username'
                                  ? `@${u.username}`
                                  : '-'}
                              </td>
                              <td className="py-3.5 px-4 text-slate-300 font-mono whitespace-nowrap">
                                {u.phone && u.phone !== 'None' ? u.phone : 'Not shared'}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-slate-400 whitespace-nowrap">
                                {u.user_id}
                              </td>
                              <td className="py-3.5 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                                    u.is_vip === 1
                                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                                      : 'bg-slate-800 text-slate-400'
                                  }`}
                                >
                                  {u.is_vip === 1 ? '⭐ VIP Active' : 'Regular'}
                                </span>
                              </td>
                              <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-xs">
                                {sDate}
                              </td>
                              <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-xs">
                                {eDate}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap">{expBadge}</td>
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openDirectMessage(u.user_id)}
                                  title="Send Message to User"
                                  className="px-2 py-1 text-xs rounded bg-violet-600/20 hover:bg-violet-600/40 text-violet-300 border border-violet-500/30 mr-2 transition"
                                >
                                  ✉️
                                </button>
                                <button
                                  disabled={actionLoadingId === u.user_id}
                                  onClick={() => handleToggleVip(u)}
                                  className={`px-3 py-1 text-xs rounded font-medium transition disabled:opacity-50 ${
                                    u.is_vip === 1
                                      ? 'bg-rose-950 text-rose-300 border border-rose-800 hover:bg-rose-900'
                                      : 'bg-amber-500 text-slate-950 font-bold hover:bg-amber-400'
                                  }`}
                                >
                                  {u.is_vip === 1 ? 'Revoke VIP' : '+ Give 30 Days'}
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Users Card View */}
                <div className="md:hidden divide-y divide-slate-800/80">
                  {filteredUsers.length === 0 ? (
                    <div className="p-8 text-center text-slate-500 text-sm">
                      No users found.
                    </div>
                  ) : (
                    filteredUsers.map((u, idx) => (
                      <div key={u.user_id} className="p-4 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-slate-100 truncate">
                              #{idx + 1} • {u.full_name || 'Anonymous'}
                            </div>
                            <div className="text-xs text-amber-400 font-mono">
                              {u.username && u.username !== 'No_username'
                                ? `@${u.username}`
                                : `ID: ${u.user_id}`}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                              u.is_vip === 1
                                ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {u.is_vip === 1 ? '⭐ VIP Active' : 'Regular'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs bg-slate-950/60 p-2.5 rounded-xl border border-slate-800/80">
                          <div>
                            <span className="text-slate-500 block text-[10px]">User ID</span>
                            <span className="font-mono text-slate-300">{u.user_id}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">Phone</span>
                            <span className="font-mono text-slate-300">
                              {u.phone && u.phone !== 'None' ? u.phone : 'Not shared'}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">Start</span>
                            <span className="font-mono text-slate-400">
                              {formatDate(u.start_date)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block text-[10px]">Expiry</span>
                            <span className="font-mono text-slate-400">
                              {formatDate(u.expiry_date)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => openDirectMessage(u.user_id)}
                            className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-violet-600/20 border border-violet-500/30 text-violet-200"
                          >
                            ✉️ Message
                          </button>
                          <button
                            disabled={actionLoadingId === u.user_id}
                            onClick={() => handleToggleVip(u)}
                            className={`flex-1 py-2 px-3 text-xs rounded-xl font-bold transition disabled:opacity-50 ${
                              u.is_vip === 1
                                ? 'bg-rose-950 text-rose-300 border border-rose-800'
                                : 'bg-amber-500 text-slate-950'
                            }`}
                          >
                            {u.is_vip === 1 ? 'Revoke VIP' : '+ Give 30 Days'}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}
        </div>
      </main>

      {/* Fixed Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-slate-900/95 backdrop-blur-lg border-t border-slate-800 px-1 py-1.5"
      >
        <div className="grid grid-cols-6 gap-0.5">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[10px] font-semibold transition ${
                  isActive ? 'text-amber-400 bg-amber-500/10' : 'text-slate-400'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
