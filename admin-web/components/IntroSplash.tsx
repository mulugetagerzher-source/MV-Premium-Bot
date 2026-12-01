'use client';

import React, { useEffect, useRef, useState } from 'react';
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
  const [countdown, setCountdown] = useState<'3' | '2' | '1' | 'ACTION'>('3');
  const [progressPct, setProgressPct] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 1. Cinema/Game 3D Starfield + Golden Ember Particle Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const starCount = width < 640 ? 75 : 140;
    const stars = Array.from({ length: starCount }, () => ({
      x: (Math.random() - 0.5) * width * 1.4,
      y: (Math.random() - 0.5) * height * 1.4,
      z: Math.random() * 900 + 80,
      gold: Math.random() > 0.35,
    }));

    const emberCount = width < 640 ? 28 : 55;
    const embers = Array.from({ length: emberCount }, () => ({
      x: Math.random() * width,
      y: height + Math.random() * 200,
      vx: (Math.random() - 0.5) * 0.8,
      vy: -(Math.random() * 1.6 + 0.7),
      size: Math.random() * 2.6 + 1,
      alpha: Math.random() * 0.65 + 0.25,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width / 2;
      const cy = height / 2;

      // 3D Starfield Warp Streaks
      for (const s of stars) {
        const prevZ = s.z;
        s.z -= 11;
        if (s.z <= 1) {
          s.x = (Math.random() - 0.5) * width * 1.4;
          s.y = (Math.random() - 0.5) * height * 1.4;
          s.z = 900;
          continue;
        }

        const sx = cx + (s.x / s.z) * 320;
        const sy = cy + (s.y / s.z) * 320;
        const px = cx + (s.x / prevZ) * 320;
        const py = cy + (s.y / prevZ) * 320;

        if (sx < -20 || sx > width + 20 || sy < -20 || sy > height + 20) continue;

        const depthAlpha = Math.max(0.1, 1 - s.z / 950);
        ctx.strokeStyle = s.gold
          ? `rgba(251, 191, 36, ${depthAlpha * 0.85})`
          : `rgba(226, 232, 240, ${depthAlpha * 0.55})`;
        ctx.lineWidth = Math.max(0.8, (1 - s.z / 950) * 2.4);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.stroke();
      }

      // Rising Golden Cinema Embers
      for (const e of embers) {
        e.x += e.vx;
        e.y += e.vy;
        if (e.y < -20) {
          e.y = height + 20;
          e.x = Math.random() * width;
        }
        ctx.fillStyle = `rgba(245, 158, 11, ${e.alpha})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  // 2. Cinema Countdown + Progress + Exit Timers (~5.1 seconds total)
  useEffect(() => {
    const t2 = setTimeout(() => setCountdown('2'), 550);
    const t1 = setTimeout(() => setCountdown('1'), 1100);
    const tAction = setTimeout(() => setCountdown('ACTION'), 1650);

    const startTime = Date.now();
    const duration = 4400;
    const pctInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgressPct(pct);
      if (pct >= 100) clearInterval(pctInterval);
    }, 50);

    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, 4500);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, 5200);

    return () => {
      clearTimeout(t2);
      clearTimeout(t1);
      clearTimeout(tAction);
      clearInterval(pctInterval);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 350);
  };

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label="Loading Wonde VIP Cinema & Entertainment Admin"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 overflow-hidden px-6 cursor-pointer select-none transition-all duration-700 ${
        exiting ? 'opacity-0 scale-110 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Live 3D Starfield + Golden Ember Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 pointer-events-none"
      />

      {/* Opening Theater Velvet Curtains (Left & Right) */}
      <div className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-[#1a0509] via-[#2b0910] to-[#120408] border-r-2 border-amber-500/40 z-30 animate-wonde-curtain-left pointer-events-none" />
      <div className="absolute inset-y-0 right-0 w-1/2 bg-gradient-to-l from-[#1a0509] via-[#2b0910] to-[#120408] border-l-2 border-amber-500/40 z-30 animate-wonde-curtain-right pointer-events-none" />

      {/* Top Cinema Film Strip */}
      <div className="absolute top-0 inset-x-0 h-9 sm:h-11 bg-slate-900/95 border-b border-amber-500/30 overflow-hidden flex items-center z-20 pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`top-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-950 border border-amber-500/40 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-400/50 uppercase">
                {i % 2 === 0 ? 'WONDE' : 'CINEMA'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Cinema Film Strip */}
      <div className="absolute bottom-0 inset-x-0 h-9 sm:h-11 bg-slate-900/95 border-t border-amber-500/30 overflow-hidden flex items-center z-20 pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip-reverse px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`bot-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-950 border border-amber-500/40 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-400/50 uppercase">
                {i % 2 === 0 ? 'VIP' : 'MOVIES'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Dual Golden Cinema Spotlight Beams */}
      <div className="absolute -top-24 left-1/4 w-48 sm:w-80 h-[125%] bg-gradient-to-b from-amber-400/20 via-amber-500/5 to-transparent blur-2xl origin-top animate-wonde-spotlight pointer-events-none" />
      <div
        className="absolute -top-24 right-1/4 w-48 sm:w-80 h-[125%] bg-gradient-to-b from-yellow-300/15 via-amber-500/5 to-transparent blur-2xl origin-top animate-wonde-spotlight pointer-events-none"
        style={{ animationDelay: '1.2s' }}
      />

      {/* Ambient Radial Gold Glow */}
      <div className="absolute w-72 h-72 sm:w-[30rem] sm:h-[30rem] rounded-full bg-amber-500/15 blur-3xl animate-wonde-glow pointer-events-none" />

      {/* Floating Movie & Entertainment Icons */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
        <Film
          className="w-7 h-7 sm:w-9 sm:h-9 text-amber-400/45 absolute top-[18%] left-[10%] animate-wonde-float"
          style={{ animationDelay: '0s' }}
        />
        <Clapperboard
          className="w-7 h-7 sm:w-9 sm:h-9 text-yellow-300/45 absolute top-[20%] right-[12%] animate-wonde-float"
          style={{ animationDelay: '0.6s' }}
        />
        <Tv
          className="w-7 h-7 sm:w-8 sm:h-8 text-amber-300/40 absolute bottom-[22%] left-[12%] animate-wonde-float"
          style={{ animationDelay: '1.1s' }}
        />
        <Ticket
          className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400/45 absolute bottom-[20%] right-[10%] animate-wonde-float"
          style={{ animationDelay: '1.6s' }}
        />
        <Music
          className="w-6 h-6 sm:w-7 sm:h-7 text-sky-400/40 absolute top-[45%] left-[6%] hidden sm:block animate-wonde-float"
          style={{ animationDelay: '0.9s' }}
        />
        <Video
          className="w-6 h-6 sm:w-7 sm:h-7 text-rose-400/40 absolute top-[44%] right-[7%] hidden sm:block animate-wonde-float"
          style={{ animationDelay: '1.4s' }}
        />
        <Star
          className="w-5 h-5 text-yellow-400/55 absolute top-[30%] left-[24%] animate-wonde-float"
          style={{ animationDelay: '0.3s' }}
        />
        <Sparkles
          className="w-5 h-5 text-amber-300/55 absolute bottom-[32%] right-[24%] animate-wonde-float"
          style={{ animationDelay: '0.8s' }}
        />
      </div>

      {/* Top-Right Game-Style Skip Pill */}
      <button
        type="button"
        onClick={(ev) => {
          ev.stopPropagation();
          handleSkip();
        }}
        className="absolute top-14 right-4 sm:right-6 z-20 px-3 py-1 rounded-full bg-slate-900/80 hover:bg-slate-800 border border-amber-500/30 text-[11px] font-mono font-bold text-amber-300 tracking-wider transition"
      >
        SKIP &gt;&gt;
      </button>

      {/* Center Emblem & Game/Cinema Sequence */}
      <div className="relative flex flex-col items-center text-center space-y-5 z-20">
        {/* Cinema Countdown / Premiere Badge */}
        <div
          className="inline-flex items-center gap-2.5 px-4 py-1.5 rounded-full bg-slate-900/90 border border-amber-500/40 text-[11px] sm:text-xs font-mono font-bold tracking-widest text-amber-300 shadow-lg animate-wonde-enter"
          style={{ animationDelay: '150ms' }}
        >
          <span className="inline-flex items-center justify-center px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-black">
            {countdown === 'ACTION' ? '🎬 VIP' : `0${countdown}`}
          </span>
          <span>
            {countdown === 'ACTION'
              ? 'NOW SHOWING • 49+ CHANNELS'
              : 'INITIALIZING CINEMA ENGINE...'}
          </span>
        </div>

        {/* 3D Logo Stage with Expanding Shockwave */}
        <div className="relative w-32 h-32 sm:w-44 sm:h-44 flex items-center justify-center">
          {/* Golden Impact Shockwave Ring */}
          <div
            className="absolute inset-0 rounded-full border-amber-400/80 animate-wonde-shockwave pointer-events-none"
            style={{ animationDelay: '0.75s' }}
          />
          <div
            className="absolute inset-0 rounded-full border-yellow-300/60 animate-wonde-shockwave pointer-events-none"
            style={{ animationDelay: '1.1s' }}
          />

          {/* Outer Dashed Cinema Reel Ring */}
          <div className="absolute -inset-2.5 rounded-full border-2 border-dashed border-amber-500/35 animate-wonde-ring-reverse" />

          {/* Spinning Gold Halo Ring */}
          <div
            className="absolute inset-0 rounded-full p-[3px] animate-wonde-ring"
            style={{
              background:
                'conic-gradient(from 0deg, rgba(245,158,11,0.98), rgba(251,191,36,0.12), rgba(245,158,11,0.05), rgba(251,191,36,0.98))',
            }}
          >
            <div className="w-full h-full rounded-full bg-slate-950" />
          </div>

          {/* 3D Slamming Logo + Lens Flare Sweep */}
          <div className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden border border-amber-400/60 shadow-2xl animate-wonde-logo">
            <img
              src="/logo.jpg"
              alt="Wonde VIP Logo"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-wonde-lens-sweep pointer-events-none" />
          </div>

          {/* Play Accent Badge */}
          <div
            className="absolute -bottom-1 right-2 w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-xl border-2 border-slate-950 animate-wonde-enter"
            style={{ animationDelay: '750ms' }}
          >
            <Play className="w-4 h-4 fill-current ml-0.5" />
          </div>
        </div>

        {/* Shimmering Title & Subtitle */}
        <div
          className="space-y-1.5 animate-wonde-enter"
          style={{ animationDelay: '450ms' }}
        >
          <h1 className="text-3xl sm:text-4xl font-black tracking-wider bg-gradient-to-r from-amber-400 via-yellow-100 to-amber-500 bg-clip-text text-transparent animate-wonde-shimmer">
            WONDE VIP ADMIN
          </h1>
          <p className="text-xs sm:text-sm text-slate-300 tracking-wide">
            🎬 የፊልምና የመዝናኛ ቻናሎች መቆጣጠሪያ • Cinema Control Center
          </p>
        </div>

        {/* Entertainment HUD Tags */}
        <div
          className="flex flex-wrap items-center justify-center gap-2 text-[11px] text-slate-200 animate-wonde-enter"
          style={{ animationDelay: '750ms' }}
        >
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-amber-500/25 inline-flex items-center gap-1">
            <Film className="w-3 h-3 text-amber-400" /> Movies
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-sky-500/25 inline-flex items-center gap-1">
            <Tv className="w-3 h-3 text-sky-400" /> Series
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-slate-900/90 border border-rose-500/25 inline-flex items-center gap-1">
            <Music className="w-3 h-3 text-rose-400" /> Entertainment
          </span>
        </div>

        {/* Game-Style Loading Bar + Percentage */}
        <div
          className="w-56 sm:w-72 space-y-1.5 animate-wonde-enter"
          style={{ animationDelay: '550ms' }}
        >
          <div className="flex items-center justify-between text-[10px] font-mono text-amber-300/80">
            <span>LOADING VIP SYSTEM</span>
            <span>{progressPct}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-900 border border-slate-800 overflow-hidden p-[1px]">
            <div className="w-full h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-orange-500 animate-wonde-progress" />
          </div>
        </div>
      </div>
    </div>
  );
}
