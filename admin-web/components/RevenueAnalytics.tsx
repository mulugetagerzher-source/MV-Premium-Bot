'use client';

import React, { useMemo } from 'react';
import { BarChart3, Download, FileSpreadsheet, TrendingUp } from 'lucide-react';

export interface AnalyticsPayment {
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

export interface AnalyticsUser {
  user_id: number;
  username?: string;
  full_name?: string;
  phone?: string;
  start_date?: string;
  expiry_date?: string;
  is_vip: number;
}

interface RevenueAnalyticsProps {
  payments: AnalyticsPayment[];
  users: AnalyticsUser[];
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  if (/[",]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function downloadCsv(filename: string, headers: string[], rows: unknown[][]) {
  const lines = [
    headers.map(csvEscape).join(','),
    ...rows.map((r) => r.map(csvEscape).join(',')),
  ];
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function RevenueAnalytics({ payments, users }: RevenueAnalyticsProps) {
  const approvedPayments = useMemo(
    () => payments.filter((p) => p.status === 'approved'),
    [payments]
  );

  // Last 14 days daily revenue
  const dailySeries = useMemo(() => {
    const days: Array<{ key: string; label: string; amount: number; count: number }> = [];
    const map = new Map<string, { amount: number; count: number }>();

    const today = new Date();
    for (let i = 13; i >= 0; i--) {
      const d = new Date(today);
      d.setDate(today.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
      days.push({ key, label, amount: 0, count: 0 });
      map.set(key, { amount: 0, count: 0 });
    }

    for (const p of approvedPayments) {
      if (!p.created_at) continue;
      const dt = new Date(p.created_at);
      if (Number.isNaN(dt.getTime())) continue;
      const key = dt.toISOString().slice(0, 10);
      const bucket = map.get(key);
      if (bucket) {
        bucket.amount += Number(p.amount) || 0;
        bucket.count += 1;
      }
    }

    return days.map((d) => {
      const b = map.get(d.key)!;
      return { ...d, amount: b.amount, count: b.count };
    });
  }, [approvedPayments]);

  const maxDayAmount = useMemo(
    () => Math.max(300, ...dailySeries.map((d) => d.amount)),
    [dailySeries]
  );

  const last14Total = useMemo(
    () => dailySeries.reduce((s, d) => s + d.amount, 0),
    [dailySeries]
  );

  // Bank breakdown
  const bankBreakdown = useMemo(() => {
    const map = new Map<string, { bank: string; amount: number; count: number }>();
    let grandTotal = 0;

    for (const p of approvedPayments) {
      const key = (p.bank || 'OTHER').toUpperCase();
      const amt = Number(p.amount) || 0;
      grandTotal += amt;
      const prev = map.get(key) || { bank: key, amount: 0, count: 0 };
      prev.amount += amt;
      prev.count += 1;
      map.set(key, prev);
    }

    return Array.from(map.values())
      .sort((a, b) => b.amount - a.amount)
      .map((item) => ({
        ...item,
        pct: grandTotal > 0 ? Math.round((item.amount / grandTotal) * 100) : 0,
      }));
  }, [approvedPayments]);

  const handleExportPayments = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `wonde_vip_payments_${todayStr}.csv`,
      ['ID', 'User ID', 'Payer Name', 'Phone', 'Transaction ID', 'Bank', 'Amount (ETB)', 'Status', 'Created At'],
      payments.map((p) => [
        p.id,
        p.user_id,
        p.payer_name,
        p.phone,
        p.transaction_id,
        p.bank || '',
        p.amount,
        p.status,
        p.created_at,
      ])
    );
  };

  const handleExportUsers = () => {
    const todayStr = new Date().toISOString().slice(0, 10);
    downloadCsv(
      `wonde_vip_users_${todayStr}.csv`,
      ['User ID', 'Full Name', 'Username', 'Phone', 'Is VIP', 'Start Date', 'Expiry Date'],
      users.map((u) => [
        u.user_id,
        u.full_name || '',
        u.username || '',
        u.phone || '',
        u.is_vip === 1 ? 'VIP' : 'Regular',
        u.start_date || '',
        u.expiry_date || '',
      ])
    );
  };

  const bankBarColor = (bank: string) => {
    if (bank.includes('TELE')) return 'from-sky-400 to-cyan-500';
    if (bank.includes('CBE')) return 'from-purple-400 to-fuchsia-500';
    if (bank.includes('BOA') || bank.includes('ABYSS')) return 'from-amber-400 to-orange-500';
    if (bank.includes('AWASH')) return 'from-emerald-400 to-teal-500';
    return 'from-slate-400 to-slate-500';
  };

  return (
    <div className="space-y-5">
      {/* Header + CSV Export Toolbar */}
      <div className="rounded-3xl wonde-glass p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-500 text-slate-950 flex items-center justify-center shrink-0 shadow-lg">
            <BarChart3 className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg sm:text-xl font-extrabold text-white">
              Revenue Analytics &amp; Reports
            </h2>
            <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
              የ 14 ቀናት የገቢ ግራፍ፣ የባንክ ክፍፍል እና የ Excel/CSV ሪፖርት ማውረጃ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportPayments}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold transition"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Payments CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportUsers}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/30 text-sky-300 text-xs font-bold transition"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Users CSV</span>
          </button>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 14-Day Revenue Bar Chart */}
        <div className="lg:col-span-8 rounded-3xl wonde-glass p-4 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">
                14-Day Revenue Trend
              </span>
              <div className="text-xl sm:text-2xl font-black text-emerald-400 mt-1 tabular-nums flex items-center gap-2">
                <span>{last14Total.toLocaleString()} ETB</span>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/25">
                  <TrendingUp className="w-3 h-3" /> Last 14d
                </span>
              </div>
            </div>
            <span className="text-xs text-slate-400">
              {approvedPayments.length} approved payments total
            </span>
          </div>

          <div className="h-56 sm:h-64 flex items-end gap-1.5 sm:gap-2.5 pt-6 pb-2 border-b border-white/[0.08]">
            {dailySeries.map((day) => {
              const heightPct = day.amount > 0 ? Math.max(8, Math.round((day.amount / maxDayAmount) * 100)) : 4;
              return (
                <div
                  key={day.key}
                  className="flex-1 h-full flex flex-col items-center justify-end group relative"
                >
                  {/* Hover Tooltip */}
                  <div className="opacity-0 group-hover:opacity-100 pointer-events-none absolute -top-2 -translate-y-full z-20 px-2.5 py-1.5 rounded-xl bg-slate-900 border border-amber-500/40 shadow-xl text-[10px] whitespace-nowrap transition">
                    <div className="font-bold text-amber-300">{day.label}</div>
                    <div className="text-emerald-300 font-mono">{day.amount.toLocaleString()} ETB</div>
                    <div className="text-slate-400">{day.count} payments</div>
                  </div>

                  {/* Bar */}
                  <div
                    className={`w-full rounded-t-lg transition-all duration-300 ${
                      day.amount > 0
                        ? 'bg-gradient-to-t from-amber-500 to-yellow-300 group-hover:from-emerald-500 group-hover:to-teal-300 shadow-lg shadow-amber-500/15'
                        : 'bg-white/[0.06]'
                    }`}
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-1 text-[9px] sm:text-[10px] font-mono text-slate-500 overflow-hidden">
            {dailySeries.map((day, idx) => (
              <span
                key={day.key}
                className={`flex-1 text-center truncate ${
                  idx % 2 === 1 ? 'hidden sm:inline' : ''
                }`}
              >
                {day.label}
              </span>
            ))}
          </div>
        </div>

        {/* Bank Breakdown */}
        <div className="lg:col-span-4 rounded-3xl wonde-glass p-4 sm:p-6 space-y-4">
          <div>
            <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">
              By Payment Method
            </span>
            <p className="text-xs text-slate-500 mt-0.5">
              የክፍያ መጠን በየባንኩ
            </p>
          </div>

          {bankBreakdown.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500">
              No approved payments yet.
            </div>
          ) : (
            <div className="space-y-4">
              {bankBreakdown.map((item) => (
                <div key={item.bank} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-200">
                      {item.bank}{' '}
                      <span className="text-slate-500 font-normal">({item.count})</span>
                    </span>
                    <span className="font-mono font-bold text-emerald-400">
                      {item.amount.toLocaleString()} ETB ({item.pct}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      className={`h-full rounded-full bg-gradient-to-r ${bankBarColor(item.bank)}`}
                      style={{ width: `${Math.max(4, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
