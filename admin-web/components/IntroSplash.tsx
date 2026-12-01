'use client';

import React, { useEffect, useState } from 'react';

interface IntroSplashProps {
  onComplete: () => void;
}

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, 1350);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, 1800);

    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 280);
  };

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label="Loading Wonde VIP Admin"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 px-6 cursor-pointer select-none transition-all duration-500 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Radial Gold Glow */}
      <div className="absolute w-72 h-72 sm:w-96 sm:h-96 rounded-full bg-amber-500/15 blur-3xl animate-wonde-glow pointer-events-none" />

      {/* Center Emblem */}
      <div className="relative flex flex-col items-center text-center space-y-5">
        <div className="relative w-28 h-28 sm:w-36 sm:h-36 flex items-center justify-center">
          {/* Spinning Gold Halo Ring */}
          <div
            className="absolute inset-0 rounded-full p-[2.5px] animate-wonde-ring"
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
            className="relative w-24 h-24 sm:w-32 sm:h-32 rounded-full object-cover shadow-2xl border border-amber-400/50 animate-wonde-logo"
          />
        </div>

        {/* Title & Subtitle */}
        <div
          className="space-y-1.5 animate-wonde-enter"
          style={{ animationDelay: '220ms' }}
        >
          <h1 className="text-2xl sm:text-3xl font-black tracking-wider bg-gradient-to-r from-amber-300 via-yellow-200 to-amber-500 bg-clip-text text-transparent">
            WONDE VIP ADMIN
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 tracking-wide">
            እንኳን ደህና መጡ • Loading Control Center...
          </p>
        </div>

        {/* Gold Progress Bar */}
        <div
          className="w-48 sm:w-56 h-1 rounded-full bg-slate-800/90 overflow-hidden animate-wonde-enter"
          style={{ animationDelay: '320ms' }}
        >
          <div className="w-full h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 animate-wonde-progress" />
        </div>

        <span
          className="text-[11px] text-slate-500 animate-wonde-enter"
          style={{ animationDelay: '450ms' }}
        >
          Tap anywhere to enter
        </span>
      </div>
    </div>
  );
}
