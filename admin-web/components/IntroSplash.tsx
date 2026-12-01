'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Film, Music, Play, Tv } from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

interface TrailerScene {
  src: string;
  headline: string;
  subline: string;
  accent: string;
  flashClass: string;
  motionClass: string;
}

const TRAILER_SCENES: TrailerScene[] = [
  {
    src: '/promo-1.jpg',
    headline: 'EPIC FANTASY',
    subline: 'SCI-FI • ACTION • ADVENTURE',
    accent: 'from-cyan-300 via-sky-200 to-blue-400',
    flashClass: 'bg-cyan-200/80',
    motionClass: 'animate-wonde-punch',
  },
  {
    src: '/promo-2.jpg',
    headline: 'PURE ACTION',
    subline: 'BLOCKBUSTER PREMIERES',
    accent: 'from-orange-300 via-amber-200 to-rose-400',
    flashClass: 'bg-amber-200/85',
    motionClass: 'animate-wonde-whip',
  },
  {
    src: '/promo-3.jpg',
    headline: '49+ VIP CHANNELS',
    subline: 'MOVIES • SERIES • THRILLERS',
    accent: 'from-fuchsia-300 via-cyan-200 to-sky-400',
    flashClass: 'bg-white/85',
    motionClass: 'animate-wonde-punch',
  },
  {
    src: '/promo-4.jpg',
    headline: 'WONDE VIP',
    subline: 'ENTERTAINMENT UNIVERSE',
    accent: 'from-amber-300 via-yellow-100 to-amber-500',
    flashClass: 'bg-amber-100/90',
    motionClass: 'animate-wonde-whip',
  },
];

const FILM_FRAMES = Array.from({ length: 28 }, (_, i) => i);

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [sceneIndex, setSceneIndex] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // 1. High-energy Sparks & Speed-Lines Particle Canvas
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

    const sparkCount = width < 640 ? 35 : 70;
    const sparks = Array.from({ length: sparkCount }, () => ({
      x: Math.random() * width,
      y: height + Math.random() * 180,
      vx: (Math.random() - 0.5) * 2.2,
      vy: -(Math.random() * 2.6 + 1.2),
      size: Math.random() * 2.6 + 0.9,
      alpha: Math.random() * 0.75 + 0.25,
      cyan: Math.random() > 0.65,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        if (s.y < -20) {
          s.y = height + 20;
          s.x = Math.random() * width;
        }
        ctx.fillStyle = s.cyan
          ? `rgba(56, 189, 248, ${s.alpha})`
          : `rgba(251, 191, 36, ${s.alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2);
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

  // 2. Fast-Cut Movie Trailer Timeline (~5.8s total)
  useEffect(() => {
    const cut1 = setTimeout(() => setSceneIndex(1), 1200);
    const cut2 = setTimeout(() => setSceneIndex(2), 2400);
    const cut3 = setTimeout(() => setSceneIndex(3), 3600);

    const startTime = Date.now();
    const duration = 5100;
    const pctInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / duration) * 100));
      setProgressPct(pct);
      if (pct >= 100) clearInterval(pctInterval);
    }, 50);

    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, 5200);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, 5850);

    return () => {
      clearTimeout(cut1);
      clearTimeout(cut2);
      clearTimeout(cut3);
      clearInterval(pctInterval);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onComplete]);

  const handleSkip = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 300);
  };

  const activeScene = TRAILER_SCENES[sceneIndex];
  const isFinale = sceneIndex === 3;

  return (
    <div
      onClick={handleSkip}
      role="status"
      aria-label="Loading Wonde VIP Movie Promo Intro"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-black overflow-hidden px-5 cursor-pointer select-none transition-all duration-700 ${
        exiting ? 'opacity-0 scale-110 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Pre-mounted Trailer Scenes for Instant Zero-Lag Fast Cuts */}
      {TRAILER_SCENES.map((scene, idx) => {
        const isCurrent = idx === sceneIndex;
        return (
          <img
            key={scene.src}
            src={scene.src}
            alt=""
            aria-hidden="true"
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none transition-opacity duration-150 ${
              isCurrent ? `opacity-100 ${scene.motionClass}` : 'opacity-0'
            }`}
          />
        );
      })}

      {/* Dark Cinema Contrast Gradient */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at center, rgba(2,6,23,0.18) 0%, rgba(2,6,23,0.58) 60%, rgba(2,6,23,0.92) 100%)',
        }}
      />

      {/* Flash-Cut Transition Frame on Each Scene Change */}
      <div
        key={`flash-${sceneIndex}`}
        className={`absolute inset-0 pointer-events-none z-20 animate-wonde-flash ${activeScene.flashClass}`}
      />

      {/* Flying Action Embers & Neon Sparks */}
      <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none z-10" />

      {/* Top Widescreen Film Strip */}
      <div className="absolute top-0 inset-x-0 h-9 sm:h-11 bg-black/90 border-b border-amber-500/30 overflow-hidden flex items-center z-30 pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`top-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-900 border border-amber-500/40 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-400/60 uppercase">
                {i % 2 === 0 ? 'WONDE' : 'VIP'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Widescreen Film Strip */}
      <div className="absolute bottom-0 inset-x-0 h-9 sm:h-11 bg-black/90 border-t border-amber-500/30 overflow-hidden flex items-center z-30 pointer-events-none">
        <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip-reverse px-2">
          {FILM_FRAMES.map((i) => (
            <div key={`bot-${i}`} className="flex items-center gap-4">
              <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-900 border border-amber-500/40 inline-block" />
              <span className="text-[10px] font-mono tracking-widest text-amber-400/60 uppercase">
                {i % 2 === 0 ? 'MOVIES' : 'SERIES'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Top-Right Skip Pill + Scene Indicator */}
      <div className="absolute top-12 sm:top-14 inset-x-4 sm:inset-x-6 z-30 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/65 border border-white/15 backdrop-blur-sm">
          {TRAILER_SCENES.map((_, idx) => (
            <span
              key={idx}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                idx === sceneIndex ? 'w-5 bg-amber-400' : 'w-1.5 bg-white/30'
              }`}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={(ev) => {
            ev.stopPropagation();
            handleSkip();
          }}
          className="pointer-events-auto px-3 py-1 rounded-full bg-black/75 hover:bg-slate-900 border border-amber-500/40 text-[11px] font-mono font-bold text-amber-300 tracking-wider transition"
        >
          SKIP &gt;&gt;
        </button>
      </div>

      {/* Center Kinetic Promo Overlay */}
      <div className="relative z-20 flex flex-col items-center text-center max-w-2xl space-y-5">
        {!isFinale ? (
          /* Kinetic Movie-Edit Scene Typography (Scenes 1–3) */
          <div key={`scene-text-${sceneIndex}`} className="space-y-3 animate-wonde-kinetic">
            <span className="inline-block px-3.5 py-1 rounded-full bg-black/60 border border-white/20 backdrop-blur-md text-[10px] sm:text-xs font-mono tracking-[0.25em] text-amber-300 uppercase">
              {activeScene.subline}
            </span>
            <h1
              className={`text-4xl sm:text-6xl font-black tracking-wider bg-gradient-to-r ${activeScene.accent} bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(0,0,0,0.9)]`}
            >
              {activeScene.headline}
            </h1>
          </div>
        ) : (
          /* Finale: Wonde VIP Logo Slam + Admin Control Reveal */
          <div className="flex flex-col items-center space-y-4">
            <div className="relative w-32 h-32 sm:w-40 sm:h-40 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-amber-400/85 animate-wonde-shockwave pointer-events-none" />
              <div className="absolute -inset-2 rounded-full border-2 border-dashed border-amber-500/40 animate-wonde-ring-reverse" />
              <div
                className="absolute inset-0 rounded-full p-[3px] animate-wonde-ring"
                style={{
                  background:
                    'conic-gradient(from 0deg, rgba(245,158,11,0.98), rgba(251,191,36,0.12), rgba(245,158,11,0.05), rgba(251,191,36,0.98))',
                }}
              >
                <div className="w-full h-full rounded-full bg-slate-950" />
              </div>

              <div className="relative w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden border border-amber-400/70 shadow-2xl animate-wonde-logo">
                <img
                  src="/logo.jpg"
                  alt="Wonde VIP Logo"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/45 to-transparent animate-wonde-lens-sweep pointer-events-none" />
              </div>

              <div
                className="absolute -bottom-1 right-2 w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-xl border-2 border-slate-950 animate-wonde-enter"
                style={{ animationDelay: '350ms' }}
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </div>
            </div>

            <div className="space-y-1 animate-wonde-enter" style={{ animationDelay: '220ms' }}>
              <h1 className="text-3xl sm:text-5xl font-black tracking-wider bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 bg-clip-text text-transparent animate-wonde-shimmer drop-shadow-lg">
                WONDE VIP ADMIN
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 tracking-wide">
                🎬 የፊልምና የመዝናኛ ቻናሎች መቆጣጠሪያ
              </p>
            </div>
          </div>
        )}

        {/* Bottom Entertainment HUD + Progress Bar */}
        <div className="w-60 sm:w-80 space-y-2 pt-2">
          <div className="flex items-center justify-center gap-2 text-[10px] sm:text-[11px] text-slate-200">
            <span className="px-2 py-0.5 rounded-full bg-black/65 border border-amber-500/30 inline-flex items-center gap-1 backdrop-blur-sm">
              <Film className="w-3 h-3 text-amber-400" /> Movies
            </span>
            <span className="px-2 py-0.5 rounded-full bg-black/65 border border-sky-500/30 inline-flex items-center gap-1 backdrop-blur-sm">
              <Tv className="w-3 h-3 text-sky-400" /> Series
            </span>
            <span className="px-2 py-0.5 rounded-full bg-black/65 border border-rose-500/30 inline-flex items-center gap-1 backdrop-blur-sm">
              <Music className="w-3 h-3 text-rose-400" /> Entertainment
            </span>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px] font-mono text-amber-300/90 drop-shadow">
              <span>WONDE VIP PROMO</span>
              <span>{progressPct}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-black/80 border border-white/15 overflow-hidden">
              <div className="w-full h-full rounded-full bg-gradient-to-r from-cyan-400 via-amber-400 to-orange-500 animate-wonde-progress" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
