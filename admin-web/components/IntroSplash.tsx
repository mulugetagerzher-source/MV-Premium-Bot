'use client';

import React, { useEffect, useState } from 'react';
import {
  Clapperboard,
  Film,
  Music,
  Play,
  Sparkles,
  Star,
  Ticket,
  Tv,
  Video,
} from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

const FILM_FRAMES = Array.from({ length: 28 }, (_, i) => i);

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, 3300);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, 3900);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 320);
  };

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label="Loading Wonde VIP Cinema & Entertainment Admin"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 overflow-hidden px-6 cursor-pointer select-none transition-all duration-700 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Top Cinema Film Strip */}
      <div className="absolute top-0 inset-x-0 h-9 sm:h-11 bg-slate-900/90 border-b border-amber-500/25 overflow-hidden flex items-center pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`top-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-950 border border-amber-500/35 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-500/40 uppercase">
                {i % 2 === 0 ? 'WONDE' : 'CINEMA'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Cinema Film Strip */}
      <div className="absolute bottom-0 inset-x-0 h-9 sm:h-11 bg-slate-900/90 border-t border-amber-500/25 overflow-hidden flex items-center pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip-reverse px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`bot-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-950 border border-amber-500/35 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-500/40 uppercase">
                {i % 2 === 0 ? 'VIP' : 'MOVIES'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Dual Golden Cinema Spotlight Beams */}
      <div
        className="absolute -top-24 left-1/4 w-48 sm:w-72 h-[120%] bg-gradient-to-b from-amber-400/20 via-amber-500/5 to-transparent blur-2xl origin-top animate-wonde-spotlight pointer-events-none"
      />
      <div
        className="absolute -top-24 right-1/4 w-48 sm:w-72 h-[120%] bg-gradient-to-b from-yellow-300/15 via-amber-500/5 to-transparent blur-2xl origin-top animate-wonde-spotlight pointer-events-none"
        style={{ animationDelay: '1.2s' }}
      />

      {/* Ambient Radial Gold Glow */}
      <div className="absolute w-72 h-72 sm:w-[28rem] sm:h-[28rem] rounded-full bg-amber-500/15 blur-3xl animate-wonde-glow pointer-events-none" />

      {/* Floating Movie & Entertainment Icons */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        <Film
          className="w-7 h-7 sm:w-9 sm:h-9 text-amber-400/40 absolute top-[18%] left-[10%] animate-wonde-float"
          style={{ animationDelay: '0s' }}
        />
        <Clapperboard
          className="w-7 h-7 sm:w-9 sm:h-9 text-yellow-300/40 absolute top-[20%] right-[12%] animate-wonde-float"
          style={{ animationDelay: '0.6s' }}
        />
        <Tv
          className="w-7 h-7 sm:w-8 sm:h-8 text-amber-300/35 absolute bottom-[22%] left-[12%] animate-wonde-float"
          style={{ animationDelay: '1.1s' }}
        />
        <Ticket
          className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400/40 absolute bottom-[20%] right-[10%] animate-wonde-float"
          style={{ animationDelay: '1.6s' }}
        />
        <Music
          className="w-6 h-6 sm:w-7 sm:h-7 text-sky-400/35 absolute top-[45%] left-[6%] hidden sm:block animate-wonde-float"
          style={{ animationDelay: '0.9s' }}
        />
        <Video
          className="w-6 h-6 sm:w-7 sm:h-7 text-rose-400/35 absolute top-[44%] right-[7%] hidden sm:block animate-wonde-float"
          style={{ animationDelay: '1.4s' }}
        />
        <Star
          className="w-5 h-5 text-yellow-400/50 absolute top-[30%] left-[26%] animate-wonde-float"
          style={{ animationDelay: '0.3s' }}
        />
        <Sparkles
          className="w-5 h-5 text-amber-300/50 absolute bottom-[32%] right-[25%] animate-wonde-float"
          style={{ animationDelay: '0.8s' }}
        />
      </div>

      {/* Center Emblem */}
      <div className="relative flex flex-col items-center text-center space-y-5 z-10">
        {/* Top Cinema Premiere Badge */}
        <div
          className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/30 text-[11px] sm:text-xs font-semibold tracking-wider text-amber-300 animate-wonde-enter"
          style={{ animationDelay: '120ms' }}
        >
          <Clapperboard className="w-3.5 h-3.5 text-amber-400" />
          <span>VIP MOVIES • SERIES • ENTERTAINMENT</span>
        </div>

        <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
          {/* Outer Dashed Cinema Reel Ring */}
          <div className="absolute -inset-2 rounded-full border-2 border-dashed border-amber-500/30 animate-wonde-ring-reverse" />

          {/* Spinning Gold Halo Ring */}
          <div
            className="absolute inset-0 rounded-full p-[3px] animate-wonde-ring"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(245,158,11,0.95), rgba(251,191,36,0.1), rgba(245,158,11,0.05), rgba(251,191,36,0.95))',
            }}
          >
            <div className="w-full h-full rounded-full bg-slate-950" />
          </div>

          {/* Logo */}
          <img
            src="/logo.jpg"
            alt="Wonde VIP Logo"
            className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full object-cover shadow-2xl border border-amber-400/60 animate-wonde-logo"
          />

          {/* Small Play Accent Badge */}
          <div className="absolute -bottom-1 right-2 w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-lg border-2 border-slate-950 animate-wonde-enter">
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </div>
        </div>

        {/* Title & Subtitle */}
        <div
          className="space-y-1.5 animate-wonde-enter"
          style={{ animationDelay: '350ms' }}
        >
          <h1 className="text-2xl sm:text-4xl font-black tracking-wider bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent">
            WONDE VIP ADMIN
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 tracking-wide">
            🎬 የፊልምና የመዝናኛ ቻናሎች መቆጣጠሪያ • 49+ VIP Channels
          </p>
        </div>

        {/* Entertainment Tags Row */}
        <div
          className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-300 animate-wonde-enter"
          style={{ animationDelay: '600ms' }}
        >
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 inline-flex items-center gap-1">
            <Film className="w-3 h-3 text-amber-400" /> Movies
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 inline-flex items-center gap-1">
            <Tv className="w-3 h-3 text-sky-400" /> Series
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-slate-800 inline-flex items-center gap-1">
            <Music className="w-3 h-3 text-rose-400" /> Entertainment
          </span>
        </div>

        {/* Gold Progress Bar */}
        <div
          className="w-52 sm:w-64 h-1.5 rounded-full bg-slate-800/90 overflow-hidden animate-wonde-enter"
          style={{ animationDelay: '480ms' }}
        >
          <div className="w-full h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 animate-wonde-progress" />
        </div>

        <span
          className="text-[11px] text-slate-500 animate-wonde-enter"
          style={{ animationDelay: '850ms' }}
        >
          Tap anywhere to enter dashboard →
        </span>
      </div>
    </div>
  );
}
