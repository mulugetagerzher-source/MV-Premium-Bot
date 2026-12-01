'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Play, Volume2, VolumeX } from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

const DEFAULT_DURATION_MS = 10000;

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [exiting, setExiting] = useState(false);
  const [muted, setMuted] = useState(true);
  const [watchFull, setWatchFull] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.play().catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (watchFull) return;

    const startTime = Date.now();
    const pctInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / DEFAULT_DURATION_MS) * 100));
      setProgressPct(pct);
      if (pct >= 100) clearInterval(pctInterval);
    }, 60);

    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, DEFAULT_DURATION_MS - 600);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, DEFAULT_DURATION_MS);

    return () => {
      clearInterval(pctInterval);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete, watchFull]);

  const handleEnterNow = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 320);
  };

  const handleToggleSound = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (!nextMuted) {
      // If admin unmutes to enjoy the promo, let the full trailer finish unless they click Enter
      setWatchFull(true);
    }
    if (videoRef.current) {
      videoRef.current.muted = nextMuted;
      videoRef.current.play().catch(() => {});
    }
  };

  return (
    <div
      role="status"
      aria-label="Wonde VIP Movie Promo Intro"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black overflow-hidden select-none transition-all duration-500 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Crystal-Clear Full-Quality Rotated MP4 Movie Promo */}
      <video
        ref={videoRef}
        src="/promo-video.mp4"
        autoPlay
        muted={muted}
        playsInline
        preload="auto"
        onEnded={handleEnterNow}
        onTimeUpdate={() => {
          if (watchFull && videoRef.current && videoRef.current.duration) {
            const pct = Math.round(
              (videoRef.current.currentTime / videoRef.current.duration) * 100
            );
            setProgressPct(pct);
          }
        }}
        className="w-full h-full object-contain md:object-cover"
      />

      {/* Light Top & Bottom Edge Gradients ONLY (keeps center video 100% crisp & bright) */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/75 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

      {/* Top Overlay Bar: Logo Badge + Sound Toggle + Skip */}
      <div className="absolute top-4 inset-x-4 sm:inset-x-6 z-20 flex items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-black/65 border border-amber-500/40 backdrop-blur-md">
          <img
            src="/logo.jpg"
            alt="Wonde VIP"
            className="w-6 h-6 rounded-full object-cover border border-amber-400/70"
          />
          <span className="text-xs font-black tracking-wider bg-gradient-to-r from-amber-300 to-amber-500 bg-clip-text text-transparent">
            WONDE VIP
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleToggleSound}
            title={muted ? 'Unmute Sound' : 'Mute Sound'}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/70 hover:bg-slate-900 border border-white/20 text-xs font-semibold text-white backdrop-blur-md transition"
          >
            {muted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-300" />
                <span className="hidden sm:inline">Sound Off</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-amber-400" />
                <span className="hidden sm:inline text-amber-300">Sound On</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleEnterNow}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold tracking-wide shadow-lg transition"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>ENTER ADMIN &gt;&gt;</span>
          </button>
        </div>
      </div>

      {/* Bottom Progress Bar */}
      <div className="absolute bottom-5 inset-x-4 sm:inset-x-8 z-20 max-w-xl mx-auto space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/95 drop-shadow">
          <span>🎬 WONDE VIP • CINEMA &amp; ENTERTAINMENT</span>
          <span>{progressPct}%</span>
        </div>
        <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden backdrop-blur-sm">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-500 transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
