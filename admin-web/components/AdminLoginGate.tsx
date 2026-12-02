'use client';

import React, { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

interface AdminLoginGateProps {
  children: React.ReactNode;
  onAuthenticated?: () => void;
}

export default function AdminLoginGate({ children, onAuthenticated }: AdminLoginGateProps) {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function verifySession() {
      try {
        const res = await fetch('/api/admin/auth', { cache: 'no-store' });
        const json = await res.json();
        if (json?.authenticated) {
          if (active) {
            setAuthenticated(true);
            setChecking(false);
            onAuthenticated?.();
          }
          return;
        }

        // Try seamless Telegram Mini App verification if opened inside Telegram by an Admin
        const initData = (window as any)?.Telegram?.WebApp?.initData;
        if (initData) {
          const tgRes = await fetch('/api/admin/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ telegramInitData: initData }),
          });
          const tgJson = await tgRes.json();
          if (tgJson?.authenticated && active) {
            setAuthenticated(true);
            setChecking(false);
            onAuthenticated?.();
            return;
          }
        }
      } catch {
        // Fall through to login form
      }
      if (active) setChecking(false);
    }

    verifySession();
    return () => {
      active = false;
    };
  }, [onAuthenticated]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setError('እባክዎ የአድሚን የይለፍ ቃል / PIN ያስገቡ።');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const json = await res.json();
      if (res.ok && json?.authenticated) {
        setAuthenticated(true);
        setPassword('');
        onAuthenticated?.();
      } else {
        setError(json?.error || 'የተሳሳተ የይለፍ ቃል ነው።');
      }
    } catch {
      setError('የኔትወርክ ስህተት — ደግመው ይሞክሩ።');
    } finally {
      setSubmitting(false);
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen wonde-bg-grid bg-[#05060b] text-slate-100 flex items-center justify-center p-6">
        <div className="rounded-3xl wonde-glass p-7 flex flex-col items-center gap-3 text-center">
          <img
            src="/logo.jpg"
            alt="Wonde VIP"
            className="w-16 h-16 rounded-full object-cover border-2 border-amber-500/60 animate-pulse"
          />
          <div className="text-sm font-semibold text-amber-300">Verifying Admin Session...</div>
        </div>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen wonde-bg-grid bg-[#05060b] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl wonde-glass p-6 sm:p-8 space-y-6 animate-wonde-enter">
          <div className="text-center space-y-3">
            <div className="relative w-20 h-20 mx-auto">
              <img
                src="/logo.jpg"
                alt="Wonde VIP Logo"
                className="w-20 h-20 rounded-full object-cover border-2 border-amber-500/70 shadow-xl"
              />
              <span className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-amber-500 text-slate-950 flex items-center justify-center border-2 border-[#05060b]">
                <Lock className="w-3.5 h-3.5" />
              </span>
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 bg-clip-text text-transparent">
                WONDE VIP ADMIN
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1">
                ወደ አድሚን መቆጣጠሪያ ለመግባት የይለፍ ቃል (PIN) ያስገቡ
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-400"
              >
                Admin Password / PIN
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter Admin Password..."
                  className="w-full pl-4 pr-11 py-3 rounded-2xl bg-black/50 border border-white/15 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 transition"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-1"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div className="px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition disabled:opacity-50"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{submitting ? 'Checking...' : 'Unlock Admin Panel'}</span>
            </button>
          </form>

          <p className="text-center text-[11px] text-slate-500">
            Protected by HMAC session • Telegram Mini App auto-verified for Admins
          </p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
