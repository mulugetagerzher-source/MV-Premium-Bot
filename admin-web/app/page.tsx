'use client';

export const dynamic = 'force-dynamic';

import React, { useCallback, useEffect, useState, useMemo } from 'react';
import {
  BarChart3,
  Bot,
  Clock,
  CreditCard,
  Crown,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Megaphone,
  MessageSquare,
  Radio,
  RefreshCw,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import WindowControls from '../components/WindowControls';
import AdminComposer, { ComposerMode } from '../components/AdminComposer';
import IntroSplash from '../components/IntroSplash';
import AdminLoginGate from '../components/AdminLoginGate';
import RevenueAnalytics from '../components/RevenueAnalytics';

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

type AdminTab = 'dashboard' | 'payments' | 'analytics' | 'users' | ComposerMode;

function getDaysForAmount(amount: number): number {
  if (amount >= 3000) return 365;
  if (amount >= 1600) return 180;
  if (amount >= 800) return 90;
  if (amount >= 600) return 60;
  return 30;
}

function calculateStackedExpiryIso(existingExpiry: string | undefined, days: number): string {
  const now = Date.now();
  const baseMs = existingExpiry ? new Date(existingExpiry).getTime() : 0;
  const start = !isNaN(baseMs) && baseMs > now ? new Date(baseMs) : new Date(now);
  start.setDate(start.getDate() + days);
  return start.toISOString();
}
type WindowState = 'open' | 'minimized' | 'closed';
type PaymentFilter = 'all' | 'approved' | 'pending' | 'rejected';
type UserFilter = 'all' | 'vip' | 'expiring' | 'regular';

function getInitials(name?: string | null): string {
  if (!name || !name.trim()) return 'W';
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

function getBankBadgeStyle(bank?: string | null): string {
  const b = (bank || '').toLowerCase();
  if (b.includes('tele')) return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
  if (b.includes('cbe')) return 'bg-purple-500/15 text-purple-300 border-purple-500/30';
  if (b.includes('boa') || b.includes('abyss'))
    return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (b.includes('awash')) return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
  return 'bg-white/[0.06] text-slate-300 border-white/10';
}

export default function AdminDashboardPage() {
  return (
    <AdminLoginGate>
      <AdminDashboardWorkspace />
    </AdminLoginGate>
  );
}

function AdminDashboardWorkspace() {
  const [users, setUsers] = useState<User[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [channelCount, setChannelCount] = useState<number>(49);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [searchQuery, setSearchQuery] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all');
  const [userFilter, setUserFilter] = useState<UserFilter>('all');
  const [actionLoadingId, setActionLoadingId] = useState<string | number | null>(null);
  const [prefilledUserId, setPrefilledUserId] = useState<string>('');

  // Window controls & entrance animation state (matches — ❐ × in top-right)
  const [windowState, setWindowState] = useState<WindowState>('open');
  const [isMaximized, setIsMaximized] = useState<boolean>(true);
  const [statusNotice, setStatusNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showIntro, setShowIntro] = useState<boolean>(true);
  const [showPasswordModal, setShowPasswordModal] = useState<boolean>(false);
  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showPwdFields, setShowPwdFields] = useState<boolean>(false);
  const [passwordSaving, setPasswordSaving] = useState<boolean>(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);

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
      if (paymentsRes.data) {
        setPayments(
          ((paymentsRes.data || []) as Payment[]).filter(
            (p) => (p.status as string) !== 'system'
          )
        );
      }
    } catch (err) {
      console.error('Error fetching data from Supabase:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();

    fetch('/api/admin/send')
      .then((r) => r.json())
      .then((d) => {
        if (d?.ok && typeof d.channelCount === 'number') {
          setChannelCount(d.channelCount);
        }
      })
      .catch(() => {});

    const tgApp = (window as any)?.Telegram?.WebApp;
    if (tgApp) {
      try {
        tgApp.ready();
        tgApp.expand();
      } catch {}
    }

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

    const vipRate = users.length > 0 ? Math.round((activeVips / users.length) * 100) : 0;

    return {
      totalRevenue,
      activeVips,
      expiringSoon,
      totalUsers: users.length,
      vipRate,
    };
  }, [payments, users]);

  const handleToggleVip = async (user: User) => {
    setActionLoadingId(user.user_id);
    const newStatus = user.is_vip === 1 ? 0 : 1;
    const nowStr = new Date().toISOString();
    const expiryStr = calculateStackedExpiryIso(user.expiry_date, 30);

    const payload =
      newStatus === 1
        ? { is_vip: 1, start_date: nowStr, expiry_date: expiryStr, updated_at: nowStr }
        : { is_vip: 0, updated_at: nowStr };

    await supabase.from('users').update(payload).eq('user_id', user.user_id);
    await fetch('/api/admin/vip', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: user.user_id,
        action: newStatus === 1 ? 'grant' : 'revoke',
        notifyUser: newStatus === 1,
      }),
    }).catch(() => {});
    await fetchData();
    setActionLoadingId(null);
  };

  const handleUpdatePaymentStatus = async (
    payment: Payment,
    status: 'approved' | 'rejected'
  ) => {
    setActionLoadingId(payment.id);
    await supabase.from('payments').update({ status }).eq('id', payment.id);

    if (status === 'approved') {
      const existingUser = userMap.get(payment.user_id);
      const days = getDaysForAmount(Number(payment.amount) || 300);
      const nowStr = new Date().toISOString();
      const expiryStr = calculateStackedExpiryIso(existingUser?.expiry_date, days);

      await supabase.from('users').upsert(
        {
          user_id: payment.user_id,
          full_name: existingUser?.full_name || payment.payer_name || `User ${payment.user_id}`,
          username: existingUser?.username || 'No_username',
          is_vip: 1,
          start_date: nowStr,
          expiry_date: expiryStr,
          updated_at: nowStr,
        },
        { onConflict: 'user_id' }
      );

      await fetch('/api/admin/vip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: payment.user_id,
          action: 'grant',
          notifyUser: true,
          amount: Number(payment.amount) || 300,
        }),
      }).catch(() => {});
    }

    await fetchData();
    setActionLoadingId(null);
  };

  const handleLogout = async () => {
    await fetch('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
    window.location.reload();
  };

  const openPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordError(null);
    setShowPwdFields(false);
    setShowPasswordModal(true);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);

    if (!currentPassword.trim()) {
      setPasswordError('እባክዎ የአሁኑን የይለፍ ቃል ያስገቡ።');
      return;
    }
    if (newPassword.trim().length < 4) {
      setPasswordError('አዲሱ የይለፍ ቃል ቢያንስ 4 ቁምፊዎች መሆን አለበት።');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      setPasswordError('አዲሱ የይለፍ ቃል እና ማረጋገጫው አይመሳሰሉም።');
      return;
    }

    setPasswordSaving(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: currentPassword.trim(),
          newPassword: newPassword.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok) {
        setPasswordError(json?.error || 'ፓስወርዱን መቀየር አልተቻለም።');
        return;
      }

      setShowPasswordModal(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatusNotice({
        ok: true,
        text: '🔐 የአድሚን የይለፍ ቃል (Password/PIN) በተሳካ ሁኔታ ተቀይሯል!',
      });
      setTimeout(() => setStatusNotice(null), 5000);
    } catch {
      setPasswordError('የኔትወርክ ስህተት — ደግመው ይሞክሩ።');
    } finally {
      setPasswordSaving(false);
    }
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
    } catch {}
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
      if (paymentFilter !== 'all' && p.status !== paymentFilter) return false;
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
  }, [payments, userMap, searchQuery, paymentFilter]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase();
    const now = Date.now();
    const tomorrow = now + 24 * 60 * 60 * 1000;

    return users.filter((u) => {
      if (userFilter === 'vip' && u.is_vip !== 1) return false;
      if (userFilter === 'regular' && u.is_vip === 1) return false;
      if (userFilter === 'expiring') {
        if (!u.expiry_date || u.is_vip !== 1) return false;
        const exp = new Date(u.expiry_date).getTime();
        if (!(exp > now && exp <= tomorrow)) return false;
      }

      return (
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        String(u.user_id).includes(q)
      );
    });
  }, [users, searchQuery, userFilter]);

  const navItems: Array<{
    id: AdminTab;
    label: string;
    shortLabel: string;
    group: 'manage' | 'broadcast';
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    {
      id: 'dashboard',
      label: 'Dashboard',
      shortLabel: 'Dashboard',
      group: 'manage',
      icon: LayoutDashboard,
    },
    {
      id: 'payments',
      label: 'Transactions',
      shortLabel: 'Payments',
      group: 'manage',
      icon: CreditCard,
      badge: payments.length,
    },
    {
      id: 'analytics',
      label: 'Revenue & Reports',
      shortLabel: 'Stats',
      group: 'manage',
      icon: BarChart3,
    },
    {
      id: 'users',
      label: 'VIP Subscribers',
      shortLabel: 'Users',
      group: 'manage',
      icon: Users,
      badge: users.length,
    },
    {
      id: 'post_bot',
      label: 'Post to Bot',
      shortLabel: 'Post Bot',
      group: 'broadcast',
      icon: Bot,
    },
    {
      id: 'post_channels',
      label: 'Post to VIP Channels',
      shortLabel: 'Channels',
      group: 'broadcast',
      icon: Radio,
      badge: channelCount,
    },
    {
      id: 'message_all',
      label: 'Msg All Users',
      shortLabel: 'Msg All',
      group: 'broadcast',
      icon: Megaphone,
    },
    {
      id: 'message_user',
      label: 'Msg by User ID',
      shortLabel: 'Msg ID',
      group: 'broadcast',
      icon: MessageSquare,
    },
  ];

  const activeNav = navItems.find((n) => n.id === activeTab) || navItems[0];

  // Closed window view
  if (windowState === 'closed') {
    return (
      <div className="min-h-screen wonde-bg-grid bg-[#05060b] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-sm w-full rounded-3xl wonde-glass p-7 text-center space-y-5">
          <img
            src="/logo.jpg"
            alt="Wonde VIP Logo"
            className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-amber-500/60 shadow-xl"
          />
          <div>
            <div className="text-xl font-black bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent">
              WONDE VIP ADMIN
            </div>
            <p className="text-sm text-slate-400 mt-1.5">
              የአድሚን ገጹ ተዘግቷል። እንደገና ለመክፈት ከታች ያለውን ቁልፍ ይጫኑ።
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWindowState('open')}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-sm shadow-lg transition"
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
      <div className="min-h-screen wonde-bg-grid bg-[#05060b] text-slate-100 p-4 flex items-start justify-center">
        <div className="w-full max-w-2xl rounded-2xl wonde-glass px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/logo.jpg"
              alt="Wonde VIP"
              className="w-8 h-8 rounded-full object-cover border border-amber-500/60 shrink-0"
            />
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
            <span className="font-black text-sm bg-gradient-to-r from-amber-300 to-amber-500 bg-clip-text text-transparent truncate">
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
              className="px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold transition"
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
    <div className="min-h-screen wonde-bg-grid bg-[#05060b] text-slate-100 overflow-x-hidden pb-24 md:pb-8 font-sans">
      {showIntro && <IntroSplash onComplete={handleIntroComplete} />}

      <div
        className={`mx-auto px-3 sm:px-5 lg:px-6 pt-3 sm:pt-5 flex gap-5 ${
          isMaximized ? 'max-w-full' : 'max-w-7xl'
        }`}
      >
        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* DESKTOP FLOATING GLASS SIDEBAR                                    */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <aside className="hidden lg:flex lg:flex-col lg:w-64 xl:w-72 shrink-0 sticky top-5 h-[calc(100vh-2.5rem)] rounded-3xl wonde-glass p-4 justify-between animate-wonde-enter">
          <div className="space-y-5 overflow-y-auto pr-0.5">
            {/* Brand Card */}
            <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
              <img
                src="/logo.jpg"
                alt="Wonde VIP Logo"
                className="w-11 h-11 rounded-full object-cover border-2 border-amber-500/70 shadow-lg shrink-0"
              />
              <div className="min-w-0">
                <div className="text-sm font-black tracking-wide bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent truncate">
                  WONDE VIP
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  <span>Command Center</span>
                </div>
              </div>
            </div>

            {/* Navigation Group: Management */}
            <div className="space-y-1.5">
              <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Management
              </div>
              {navItems
                .filter((i) => i.group === 'manage')
                .map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                        isActive
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20'
                          : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {typeof tab.badge === 'number' && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-slate-950/20 text-slate-950'
                              : 'bg-white/[0.07] text-slate-300'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>

            {/* Navigation Group: Broadcast & Messaging */}
            <div className="space-y-1.5">
              <div className="px-3 text-[10px] font-bold uppercase tracking-widest text-slate-500">
                Broadcast &amp; Messaging
              </div>
              {navItems
                .filter((i) => i.group === 'broadcast')
                .map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setActiveTab(tab.id)}
                      className={`w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition-all ${
                        isActive
                          ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow-lg shadow-amber-500/20'
                          : 'text-slate-300 hover:bg-white/[0.05] hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                      </span>
                      {typeof tab.badge === 'number' && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums ${
                            isActive
                              ? 'bg-slate-950/20 text-slate-950'
                              : 'bg-white/[0.07] text-slate-300'
                          }`}
                        >
                          {tab.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Sidebar Bottom Actions */}
          <div className="space-y-2 pt-3 border-t border-white/[0.08]">
            <button
              type="button"
              onClick={() => setShowIntro(true)}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-xs font-semibold text-amber-300 transition"
            >
              <Film className="w-3.5 h-3.5" />
              <span>Replay Cinema Intro</span>
            </button>
            <button
              type="button"
              onClick={openPasswordModal}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-semibold text-slate-200 transition"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-400" />
              <span>Change Password</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-semibold text-rose-300 transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock / Sign Out</span>
            </button>
            <div className="flex items-center justify-between px-2 text-[11px] text-slate-500">
              <span>Supabase Realtime</span>
              <span className="text-emerald-400 font-semibold">● Online</span>
            </div>
          </div>
        </aside>

        {/* ══════════════════════════════════════════════════════════════════ */}
        {/* MAIN WORKSPACE COLUMN                                             */}
        {/* ══════════════════════════════════════════════════════════════════ */}
        <div className="flex-1 min-w-0 space-y-5">
          {/* Top Glass Command Bar */}
          <header className="sticky top-3 z-30 rounded-2xl wonde-glass px-3.5 sm:px-5 py-3 animate-wonde-enter">
            <div className="flex items-center justify-between gap-2">
              {/* Left: Mobile Brand OR Desktop Active View Title */}
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src="/logo.jpg"
                  alt="Wonde VIP Logo"
                  className="w-9 h-9 rounded-full object-cover border border-amber-500/70 shadow-md shrink-0 lg:hidden"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h1 className="text-base sm:text-xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 bg-clip-text text-transparent truncate lg:hidden">
                      WONDE VIP ADMIN
                    </h1>
                    <h1 className="hidden lg:block text-lg font-extrabold tracking-tight text-white truncate">
                      {activeNav.label}
                    </h1>
                    <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-0.5 text-[10px] font-semibold rounded-full bg-emerald-500/10 text-emerald-300 border border-emerald-500/25 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Live Sync
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 hidden sm:block truncate">
                    Wonde VIP Telegram Bot • {channelCount} Channels • Serverless Admin
                  </p>
                </div>
              </div>

              {/* Right: Action Buttons + Window Controls (— ❐ ×) */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowIntro(true)}
                  title="Replay Intro"
                  className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 transition"
                >
                  <Film className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleSyncWebhook}
                  title="Sync Telegram Webhook"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-xl bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/25 text-sky-300 transition"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sync Webhook</span>
                </button>
                <button
                  type="button"
                  onClick={fetchData}
                  title="Refresh Data"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-slate-200 transition"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  <span className="hidden sm:inline">Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={openPasswordModal}
                  title="Change Admin Password"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 text-xs font-semibold rounded-xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 text-amber-300 transition"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Change Password</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Lock / Sign Out"
                  className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 transition"
                >
                  <LogOut className="w-4 h-4" />
                </button>

                <WindowControls
                  isMaximized={isMaximized}
                  onMinimize={() => setWindowState('minimized')}
                  onToggleMaximize={handleToggleMaximize}
                  onClose={handleCloseWindow}
                />
              </div>
            </div>
          </header>

          {/* Status Toast */}
          {statusNotice && (
            <div
              className={`px-4 py-3 rounded-2xl border text-xs sm:text-sm font-medium flex items-center justify-between gap-2 backdrop-blur-md ${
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

          {/* Tablet Horizontal Nav (md to lg) + Mobile Quick Grid (< md) */}
          <div className="lg:hidden space-y-3">
            <div className="hidden md:flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl wonde-glass">
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-xl transition ${
                      isActive
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-4 gap-1.5 md:hidden p-1.5 rounded-2xl wonde-glass">
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`flex flex-col items-center justify-center gap-1 py-2 px-1 rounded-xl text-[10px] font-semibold transition ${
                      isActive
                        ? 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 shadow'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="truncate max-w-full">{tab.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 md:hidden">
              <button
                type="button"
                onClick={openPasswordModal}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl wonde-glass border border-amber-500/25 text-amber-300 text-xs font-bold transition hover:bg-amber-500/15"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Change Password</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-2xl wonde-glass border border-rose-500/25 text-rose-300 text-xs font-bold transition hover:bg-rose-500/15"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Lock / Sign Out</span>
              </button>
            </div>
          </div>

          {/* Modern KPI Stat Tiles — visible ONLY on the Dashboard tab */}
          {activeTab === 'dashboard' && (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
              {/* 1. Total Revenue */}
              <div
                className="relative overflow-hidden p-4 sm:p-5 rounded-3xl wonde-glass hover:border-emerald-500/30 transition-all animate-wonde-enter"
                style={{ animationDelay: '60ms' }}
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-emerald-500/10 blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    Revenue
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 flex items-center justify-center">
                    <Wallet className="w-4 h-4" />
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-black mt-2 text-emerald-400 tabular-nums">
                  {stats.totalRevenue.toLocaleString()}{' '}
                  <span className="text-[11px] font-semibold text-slate-400">ETB</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  {payments.length} total transactions
                </div>
              </div>

              {/* 2. Active VIPs */}
              <div
                className="relative overflow-hidden p-4 sm:p-5 rounded-3xl wonde-glass hover:border-amber-500/35 transition-all animate-wonde-enter"
                style={{ animationDelay: '120ms' }}
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-amber-500/15 blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    Active VIPs
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/25 text-amber-400 flex items-center justify-center">
                    <Crown className="w-4 h-4" />
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-black mt-2 text-amber-300 tabular-nums">
                  {stats.activeVips}{' '}
                  <span className="text-[11px] font-semibold text-slate-400">
                    ({stats.vipRate}%)
                  </span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Access to {channelCount} channels
                </div>
              </div>

              {/* 3. Expiring 24h */}
              <div
                className="relative overflow-hidden p-4 sm:p-5 rounded-3xl wonde-glass hover:border-rose-500/30 transition-all animate-wonde-enter"
                style={{ animationDelay: '180ms' }}
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-rose-500/10 blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    Expiring 24h
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-rose-500/15 border border-rose-500/25 text-rose-400 flex items-center justify-center">
                    <Clock className="w-4 h-4" />
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-black mt-2 text-rose-400 tabular-nums">
                  {stats.expiringSoon}{' '}
                  <span className="text-[11px] font-semibold text-slate-400">Users</span>
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Auto-renewal reminder window
                </div>
              </div>

              {/* 4. Total Users */}
              <div
                className="relative overflow-hidden p-4 sm:p-5 rounded-3xl wonde-glass hover:border-sky-500/30 transition-all animate-wonde-enter"
                style={{ animationDelay: '240ms' }}
              >
                <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-sky-500/10 blur-2xl pointer-events-none" />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] uppercase tracking-wider text-slate-400 font-bold">
                    Registered
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/25 text-sky-400 flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </span>
                </div>
                <div className="text-xl sm:text-2xl font-black mt-2 text-sky-400 tabular-nums">
                  {stats.totalUsers}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  All Telegram bot users
                </div>
              </div>
            </div>
          )}

          {/* Search & Quick Filter Bar (for Payments / Users tabs) */}
          {(activeTab === 'payments' || activeTab === 'users') && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl wonde-glass">
              {/* Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5">
                {activeTab === 'payments'
                  ? (
                      [
                        { id: 'all', label: 'All' },
                        { id: 'approved', label: 'Approved' },
                        { id: 'pending', label: 'Pending' },
                        { id: 'rejected', label: 'Rejected' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPaymentFilter(f.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                          paymentFilter === f.id
                            ? 'bg-amber-500 text-slate-950 shadow'
                            : 'bg-white/[0.04] text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))
                  : (
                      [
                        { id: 'all', label: 'All Users' },
                        { id: 'vip', label: 'VIP Active' },
                        { id: 'expiring', label: 'Expiring 24h' },
                        { id: 'regular', label: 'Regular' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setUserFilter(f.id)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition ${
                          userFilter === f.id
                            ? 'bg-amber-500 text-slate-950 shadow'
                            : 'bg-white/[0.04] text-slate-400 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
              </div>

              {/* Search Input */}
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={
                    activeTab === 'payments'
                      ? 'Search TID, phone, name...'
                      : 'Search name, @username, ID...'
                  }
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl bg-black/40 border border-white/10 text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:border-amber-500/60"
                />
              </div>
            </div>
          )}

          {/* Active Section Content */}
          <div key={activeTab} className="animate-wonde-enter">
            {activeTab === 'dashboard' ? (
              <div className="rounded-3xl wonde-glass p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-extrabold text-white">
                      Quick Workspace Shortcuts
                    </h2>
                    <p className="text-xs text-slate-400">
                      ከታች ያሉትን ክፍሎች በመምረጥ ክፍያዎችን፣ ተጠቃሚዎችን ወይም መልእክቶችን ያስተዳድሩ።
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    {payments.filter((p) => p.status === 'pending').length} Pending Reviews
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {navItems
                    .filter((item) => item.id !== 'dashboard')
                    .map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setActiveTab(item.id)}
                          className="flex items-center gap-2.5 p-3 rounded-2xl bg-white/[0.03] hover:bg-amber-500/10 border border-white/[0.08] hover:border-amber-500/30 text-left transition"
                        >
                          <span className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center shrink-0">
                            <Icon className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-100 truncate">
                              {item.label}
                            </div>
                            {typeof item.badge === 'number' && (
                              <div className="text-[10px] text-slate-400">
                                {item.badge} items
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                </div>
              </div>
            ) : activeTab === 'analytics' ? (
              <RevenueAnalytics payments={payments} users={users} />
            ) : activeTab === 'post_bot' ||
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
              <div className="rounded-3xl wonde-glass overflow-hidden">
                {loading ? (
                  <div className="p-14 text-center text-slate-400 text-sm animate-pulse">
                    Syncing live data from Supabase Cloud...
                  </div>
                ) : activeTab === 'payments' ? (
                  <>
                    {/* Desktop Payments Table */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs sm:text-sm">
                        <thead className="bg-white/[0.03] text-slate-400 uppercase tracking-wider text-[11px] border-b border-white/[0.08]">
                          <tr>
                            <th className="py-3.5 px-3 text-center">#</th>
                            <th className="py-3.5 px-4">Subscriber</th>
                            <th className="py-3.5 px-4">Phone</th>
                            <th className="py-3.5 px-4">User ID</th>
                            <th className="py-3.5 px-4">Payer (Bank)</th>
                            <th className="py-3.5 px-4">Transaction ID</th>
                            <th className="py-3.5 px-4">Bank</th>
                            <th className="py-3.5 px-4">Amount</th>
                            <th className="py-3.5 px-4">Dates</th>
                            <th className="py-3.5 px-4">Status</th>
                            <th className="py-3.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {filteredPayments.length === 0 ? (
                            <tr>
                              <td colSpan={11} className="py-10 text-center text-slate-500">
                                No matching transactions found.
                              </td>
                            </tr>
                          ) : (
                            filteredPayments.map((p, idx) => {
                              const u = userMap.get(p.user_id);
                              const displayName = u?.full_name || 'Anonymous';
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
                                const daysLeft = Math.ceil(
                                  (targetExpiryDate.getTime() - Date.now()) /
                                    (1000 * 60 * 60 * 24)
                                );
                                expBadge =
                                  daysLeft > 0 ? (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                                      {daysLeft}d left
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/25">
                                      Expired
                                    </span>
                                  );
                              } else if (p.status === 'rejected') {
                                expBadge = (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/25">
                                    Rejected
                                  </span>
                                );
                              } else {
                                expBadge = (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-yellow-500/15 text-yellow-300 border border-yellow-500/25">
                                    Pending
                                  </span>
                                );
                              }

                              return (
                                <tr key={p.id} className="hover:bg-white/[0.03] transition">
                                  <td className="py-3.5 px-3 text-center font-mono text-slate-500 text-xs">
                                    {idx + 1}
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-amber-500/25 to-orange-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center justify-center shrink-0">
                                        {getInitials(displayName)}
                                      </div>
                                      <div>
                                        <div className="font-semibold text-slate-100">
                                          {displayName}
                                        </div>
                                        <div className="text-[11px] text-amber-400/90 font-mono">
                                          {u?.username && u.username !== 'No_username'
                                            ? `@${u.username}`
                                            : 'No username'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-300 font-mono text-xs whitespace-nowrap">
                                    {phone}
                                  </td>
                                  <td className="py-3.5 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                                    {p.user_id}
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-200 whitespace-nowrap">
                                    {p.payer_name || 'N/A'}
                                  </td>
                                  <td className="py-3.5 px-4 font-mono font-semibold text-amber-300 whitespace-nowrap">
                                    {p.transaction_id}
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold uppercase ${getBankBadgeStyle(
                                        p.bank
                                      )}`}
                                    >
                                      {p.bank || 'Bank'}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 font-extrabold text-emerald-400 whitespace-nowrap tabular-nums">
                                    {p.amount} ETB
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-[11px]">
                                    <div>{sDate}</div>
                                    <div className="text-slate-500">→ {eDate}</div>
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">{expBadge}</td>
                                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => openDirectMessage(p.user_id)}
                                      title="Message User"
                                      className="px-2.5 py-1 text-xs rounded-xl bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 mr-1.5 transition"
                                    >
                                      ✉️
                                    </button>
                                    {p.status !== 'approved' && (
                                      <button
                                        disabled={actionLoadingId === p.id}
                                        onClick={() => handleUpdatePaymentStatus(p, 'approved')}
                                        className="px-3 py-1 text-xs rounded-xl bg-emerald-600 hover:bg-emerald-500 font-semibold text-white mr-1.5 transition disabled:opacity-50"
                                      >
                                        Approve
                                      </button>
                                    )}
                                    {p.status !== 'rejected' && (
                                      <button
                                        disabled={actionLoadingId === p.id}
                                        onClick={() => handleUpdatePaymentStatus(p, 'rejected')}
                                        className="px-3 py-1 text-xs rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/30 text-rose-300 transition disabled:opacity-50"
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
                    <div className="md:hidden divide-y divide-white/[0.06]">
                      {filteredPayments.length === 0 ? (
                        <div className="p-8 text-center text-slate-500 text-sm">
                          No matching transactions found.
                        </div>
                      ) : (
                        filteredPayments.map((p, idx) => {
                          const u = userMap.get(p.user_id);
                          const displayName = u?.full_name || 'Anonymous';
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
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-500/25 to-orange-500/25 border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center justify-center shrink-0">
                                    {getInitials(displayName)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-sm font-bold text-slate-100 truncate">
                                      #{idx + 1} • {displayName}
                                    </div>
                                    <div className="text-xs text-amber-400 font-mono truncate">
                                      {u?.username && u.username !== 'No_username'
                                        ? `@${u.username}`
                                        : `ID: ${p.user_id}`}
                                    </div>
                                  </div>
                                </div>
                                <div className="text-right shrink-0 space-y-1">
                                  <div className="text-sm font-black text-emerald-400 tabular-nums">
                                    {p.amount} ETB
                                  </div>
                                  <div className="flex items-center justify-end gap-1">
                                    <span
                                      className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-bold uppercase ${getBankBadgeStyle(
                                        p.bank
                                      )}`}
                                    >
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

                              <div className="grid grid-cols-2 gap-2 text-xs bg-black/35 p-3 rounded-2xl border border-white/[0.06]">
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
                                  <span className="text-slate-500 block text-[10px]">
                                    Phone / ID
                                  </span>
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
                                  className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-200"
                                >
                                  ✉️ Message
                                </button>
                                {p.status !== 'approved' && (
                                  <button
                                    disabled={actionLoadingId === p.id}
                                    onClick={() => handleUpdatePaymentStatus(p, 'approved')}
                                    className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-emerald-600 text-white disabled:opacity-50"
                                  >
                                    Approve
                                  </button>
                                )}
                                {p.status !== 'rejected' && (
                                  <button
                                    disabled={actionLoadingId === p.id}
                                    onClick={() => handleUpdatePaymentStatus(p, 'rejected')}
                                    className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-200 disabled:opacity-50"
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
                        <thead className="bg-white/[0.03] text-slate-400 uppercase tracking-wider text-[11px] border-b border-white/[0.08]">
                          <tr>
                            <th className="py-3.5 px-3 text-center">#</th>
                            <th className="py-3.5 px-4">Subscriber</th>
                            <th className="py-3.5 px-4">Phone</th>
                            <th className="py-3.5 px-4">User ID</th>
                            <th className="py-3.5 px-4">Status</th>
                            <th className="py-3.5 px-4">Dates</th>
                            <th className="py-3.5 px-4">Remaining</th>
                            <th className="py-3.5 px-4 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/[0.05]">
                          {filteredUsers.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-10 text-center text-slate-500">
                                No matching users found.
                              </td>
                            </tr>
                          ) : (
                            filteredUsers.map((u, idx) => {
                              const displayName = u.full_name || 'Anonymous';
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
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                                      {daysLeft}d left
                                    </span>
                                  ) : (
                                    <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/25">
                                      Expired
                                    </span>
                                  );
                              } else if (u.is_vip === 1) {
                                expBadge = (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                                    ⭐ VIP
                                  </span>
                                );
                              } else {
                                expBadge = (
                                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/[0.06] text-slate-400 border border-white/10">
                                    Regular
                                  </span>
                                );
                              }

                              return (
                                <tr key={u.user_id} className="hover:bg-white/[0.03] transition">
                                  <td className="py-3.5 px-3 text-center font-mono text-slate-500 text-xs">
                                    {idx + 1}
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">
                                    <div className="flex items-center gap-2.5">
                                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-sky-500/25 to-indigo-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center justify-center shrink-0">
                                        {getInitials(displayName)}
                                      </div>
                                      <div>
                                        <div className="font-semibold text-slate-100">
                                          {displayName}
                                        </div>
                                        <div className="text-[11px] text-amber-400/90 font-mono">
                                          {u.username && u.username !== 'No_username'
                                            ? `@${u.username}`
                                            : 'No username'}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-300 font-mono text-xs whitespace-nowrap">
                                    {u.phone && u.phone !== 'None' ? u.phone : 'Not shared'}
                                  </td>
                                  <td className="py-3.5 px-4 font-mono text-xs text-slate-400 whitespace-nowrap">
                                    {u.user_id}
                                  </td>
                                  <td className="py-3.5 px-4">
                                    <span
                                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                                        u.is_vip === 1
                                          ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                          : 'bg-white/[0.05] text-slate-400 border border-white/10'
                                      }`}
                                    >
                                      {u.is_vip === 1 ? '⭐ VIP Active' : 'Regular'}
                                    </span>
                                  </td>
                                  <td className="py-3.5 px-4 text-slate-400 whitespace-nowrap font-mono text-[11px]">
                                    <div>{sDate}</div>
                                    <div className="text-slate-500">→ {eDate}</div>
                                  </td>
                                  <td className="py-3.5 px-4 whitespace-nowrap">{expBadge}</td>
                                  <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => openDirectMessage(u.user_id)}
                                      title="Message User"
                                      className="px-2.5 py-1 text-xs rounded-xl bg-violet-500/15 hover:bg-violet-500/30 text-violet-300 border border-violet-500/30 mr-1.5 transition"
                                    >
                                      ✉️
                                    </button>
                                    <button
                                      disabled={actionLoadingId === u.user_id}
                                      onClick={() => handleToggleVip(u)}
                                      className={`px-3 py-1 text-xs rounded-xl font-semibold transition disabled:opacity-50 ${
                                        u.is_vip === 1
                                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25'
                                          : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold hover:from-amber-400 hover:to-orange-400'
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
                    <div className="md:hidden divide-y divide-white/[0.06]">
                      {filteredUsers.length === 0 ? (
                        <div className="p-8 text-center text-slate-500 text-sm">
                          No matching users found.
                        </div>
                      ) : (
                        filteredUsers.map((u, idx) => {
                          const displayName = u.full_name || 'Anonymous';
                          return (
                            <div key={u.user_id} className="p-4 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <div className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500/25 to-indigo-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold flex items-center justify-center shrink-0">
                                    {getInitials(displayName)}
                                  </div>
                                  <div className="min-w-0">
                                    <div className="text-sm font-bold text-slate-100 truncate">
                                      #{idx + 1} • {displayName}
                                    </div>
                                    <div className="text-xs text-amber-400 font-mono truncate">
                                      {u.username && u.username !== 'No_username'
                                        ? `@${u.username}`
                                        : `ID: ${u.user_id}`}
                                    </div>
                                  </div>
                                </div>
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                                    u.is_vip === 1
                                      ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                      : 'bg-white/[0.06] text-slate-400'
                                  }`}
                                >
                                  {u.is_vip === 1 ? '⭐ VIP Active' : 'Regular'}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-2 text-xs bg-black/35 p-3 rounded-2xl border border-white/[0.06]">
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
                                  className="flex-1 py-2 px-3 text-xs font-semibold rounded-xl bg-violet-500/15 border border-violet-500/30 text-violet-200"
                                >
                                  ✉️ Message
                                </button>
                                <button
                                  disabled={actionLoadingId === u.user_id}
                                  onClick={() => handleToggleVip(u)}
                                  className={`flex-1 py-2 px-3 text-xs rounded-xl font-bold transition disabled:opacity-50 ${
                                    u.is_vip === 1
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                      : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950'
                                  }`}
                                >
                                  {u.is_vip === 1 ? 'Revoke VIP' : '+ Give 30 Days'}
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Change Password Modal */}
      {showPasswordModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
          onClick={() => !passwordSaving && setShowPasswordModal(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl wonde-glass p-6 space-y-5 animate-wonde-enter border border-amber-500/30 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-extrabold text-white">
                    ፓስወርድ መቀየሪያ (Change Password)
                  </h3>
                  <p className="text-xs text-slate-400">
                    አዲስ የአድሚን የይለፍ ቃል / PIN ያዘጋጁ
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={passwordSaving}
                onClick={() => setShowPasswordModal(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/[0.06] transition"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleChangePassword} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Current Password / PIN
                </label>
                <div className="relative">
                  <input
                    type={showPwdFields ? 'text' : 'password'}
                    autoFocus
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="የአሁኑ ፓስወርድ..."
                    className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwdFields((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                    aria-label={showPwdFields ? 'Hide passwords' : 'Show passwords'}
                  >
                    {showPwdFields ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  New Password / PIN
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="አዲስ ፓስወርድ (ቢያንስ 4 ቁምፊ)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Confirm New Password
                </label>
                <input
                  type={showPwdFields ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="አዲሱን ፓስወርድ ደግመው ያስገቡ..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
                />
              </div>

              {passwordError && (
                <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-medium">
                  {passwordError}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={passwordSaving}
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-300 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passwordSaving}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-xs shadow-lg transition disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{passwordSaving ? 'Saving...' : 'Save Password'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating Glass Mobile Bottom Navigation Dock */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-2.5 inset-x-2.5 z-40 rounded-2xl bg-slate-900/90 backdrop-blur-xl border border-white/10 shadow-2xl px-1 py-1.5"
      >
        <div className="grid grid-cols-8 gap-0.5">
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
                className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-xl text-[10px] font-semibold transition ${
                  isActive
                    ? 'text-slate-950 bg-gradient-to-r from-amber-400 to-orange-400 shadow'
                    : 'text-slate-400 hover:text-white'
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
