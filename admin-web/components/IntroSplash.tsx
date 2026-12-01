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
  Volume2,
  VolumeX,
} from 'lucide-react';

interface IntroSplashProps {
  onComplete: () => void;
}

const VIDEO_STAGE_MS = 9000;
const BRAND_STAGE_MS = 3000;
const FILM_FRAMES = Array.from({ length: 28 }, (_, i) => i);

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [stage, setStage] = useState<'video' | 'brand'>('video');
  const [exiting, setExiting] = useState(false);
  const [muted, setMuted] = useState(true);
  const [watchFull, setWatchFull] = useState(false);
  const [videoPct, setVideoPct] = useState(0);
  const [brandPct, setBrandPct] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Start video playback cleanly on mount
  useEffect(() => {
    const vid = videoRef.current;
    if (vid) {
      vid.play().catch(() => {});
    }
  }, []);

  // Stage 1: Trailer Video timer (unless unmuted to watch full trailer)
  useEffect(() => {
    if (stage !== 'video' || watchFull) return;

    const startTime = Date.now();
    const pctInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / VIDEO_STAGE_MS) * 100));
      setVideoPct(pct);
      if (pct >= 100) clearInterval(pctInterval);
    }, 60);

    const toBrandTimer = setTimeout(() => {
      setStage('brand');
    }, VIDEO_STAGE_MS);

    return () => {
      clearInterval(pctInterval);
      clearTimeout(toBrandTimer);
    };
  }, [stage, watchFull]);

  // Stage 2: Wonde VIP Animated Brand Finale -> Enter Dashboard
  useEffect(() => {
    if (stage !== 'brand') return;

    const startTime = Date.now();
    const pctInterval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const pct = Math.min(100, Math.round((elapsed / (BRAND_STAGE_MS - 350)) * 100));
      setBrandPct(pct);
      if (pct >= 100) clearInterval(pctInterval);
    }, 45);

    const fadeTimer = setTimeout(() => {
      setExiting(true);
    }, BRAND_STAGE_MS - 450);

    const doneTimer = setTimeout(() => {
      onComplete();
    }, BRAND_STAGE_MS);

    return () => {
      clearInterval(pctInterval);
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [stage, onComplete]);

  // Golden Embers Particle Canvas during Stage 2 (Brand Finale)
  useEffect(() => {
    if (stage !== 'brand') return;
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

    const emberCount = width < 640 ? 32 : 65;
    const embers = Array.from({ length: emberCount }, () => ({
      x: Math.random() * width,
      y: height + Math.random() * 180,
      vx: (Math.random() - 0.5) * 1.1,
      vy: -(Math.random() * 2.1 + 0.8),
      size: Math.random() * 2.6 + 0.9,
      alpha: Math.random() * 0.7 + 0.25,
    }));

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      for (const e of embers) {
        e.x += e.vx;
        e.y += e.vy;
        if (e.y < -20) {
          e.y = height + 20;
          e.x = Math.random() * width;
        }
        ctx.fillStyle = `rgba(251, 191, 36, ${e.alpha})`;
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
  }, [stage]);

  const handleGoToBrand = () => {
    if (stage === 'brand') return;
    setStage('brand');
  };

  const handleEnterDashboard = () => {
    if (exiting) return;
    setExiting(true);
    setTimeout(onComplete, 320);
  };

  const handleToggleSound = (ev: React.MouseEvent) => {
    ev.stopPropagation();
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (!nextMuted) {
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
      aria-label="Wonde VIP Movie Promo & Animated Intro"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950 overflow-hidden select-none transition-all duration-500 ${
        exiting ? 'opacity-0 scale-105 pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* STAGE 1: CRYSTAL-CLEAR HD MOVIE TRAILER VIDEO                       */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {stage === 'video' && (
        <div className="relative w-full h-full flex items-center justify-center bg-black">
          <video
            ref={videoRef}
            src="/promo-video.mp4"
            autoPlay
            muted={muted}
            playsInline
            preload="auto"
            onEnded={handleGoToBrand}
            onTimeUpdate={() => {
              if (watchFull && videoRef.current && videoRef.current.duration) {
                const pct = Math.round(
                  (videoRef.current.currentTime / videoRef.current.duration) * 100
                );
                setVideoPct(pct);
              }
            }}
            className="w-full h-full object-contain md:object-cover"
          />

          {/* Light Edge Gradients for Readability */}
          <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-black/75 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

          {/* Top Controls */}
          <div className="absolute top-4 inset-x-4 sm:inset-x-6 z-20 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/65 border border-amber-500/40 backdrop-blur-md">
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
                onClick={handleGoToBrand}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-slate-900/85 hover:bg-slate-800 border border-amber-500/40 text-amber-300 text-xs font-bold transition"
              >
                <span>SKIP VIDEO &gt;&gt;</span>
              </button>
            </div>
          </div>

          {/* Bottom Progress */}
          <div className="absolute bottom-5 inset-x-4 sm:inset-x-8 z-20 max-w-xl mx-auto space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-amber-300/95 drop-shadow">
              <span>🎬 VIP MOVIE TRAILER</span>
              <span>{videoPct}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-white/20 overflow-hidden backdrop-blur-sm">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-500 transition-all duration-150"
                style={{ width: `${videoPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════════ */}
      {/* STAGE 2: WONDE VIP ANIMATED LOGO & CINEMA FINALE                    */}
      {/* ════════════════════════════════════════════════════════════════════ */}
      {stage === 'brand' && (
        <div
          onClick={handleEnterDashboard}
          className="relative w-full h-full flex flex-col items-center justify-center bg-slate-950 px-6 cursor-pointer"
        >
          {/* Flash Reveal Transition */}
          <div className="absolute inset-0 bg-amber-100/80 animate-wonde-flash pointer-events-none z-30" />

          {/* Rising Golden Embers */}
          <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none z-10" />

          {/* Top Cinema Film Strip */}
          <div className="absolute top-0 inset-x-0 h-9 sm:h-11 bg-slate-900/95 border-b border-amber-500/30 overflow-hidden flex items-center z-20 pointer-events-none">
            <div className="flex items-center gap-4 whitespace-nowrap min-w-max animate-wonde-filmstrip px-2">
              {FILM_FRAMES.map((i) => (
                <div key={`top-${i}`} className="flex items-center gap-4">
                  <span className="w-4 h-3 sm:w-5 sm:h-3.5 rounded-[3px] bg-slate-950 border border-amber-500/40 inline-block" />
                  <span className="text-[10px] font-mono tracking-widest text-amber-400/60 uppercase">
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
                  <span className="text-[10px] font-mono tracking-widest text-amber-400/60 uppercase">
                    {i % 2 === 0 ? 'VIP' : 'MOVIES'}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Ambient Radial Gold Glow */}
          <div className="absolute w-72 h-72 sm:w-[28rem] sm:h-[28rem] rounded-full bg-amber-500/20 blur-3xl animate-wonde-glow pointer-events-none" />

          {/* Floating Cinema & Entertainment Icons */}
          <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
            <Film
              className="w-7 h-7 sm:w-9 sm:h-9 text-amber-400/45 absolute top-[18%] left-[10%] animate-wonde-float"
              style={{ animationDelay: '0s' }}
            />
            <Clapperboard
              className="w-7 h-7 sm:w-9 sm:h-9 text-yellow-300/45 absolute top-[20%] right-[12%] animate-wonde-float"
              style={{ animationDelay: '0.4s' }}
            />
            <Tv
              className="w-7 h-7 sm:w-8 sm:h-8 text-amber-300/40 absolute bottom-[22%] left-[12%] animate-wonde-float"
              style={{ animationDelay: '0.8s' }}
            />
            <Ticket
              className="w-7 h-7 sm:w-8 sm:h-8 text-amber-400/45 absolute bottom-[20%] right-[10%] animate-wonde-float"
              style={{ animationDelay: '1.1s' }}
            />
            <Music
              className="w-6 h-6 sm:w-7 sm:h-7 text-sky-400/40 absolute top-[45%] left-[6%] hidden sm:block animate-wonde-float"
              style={{ animationDelay: '0.6s' }}
            />
            <Video
              className="w-6 h-6 sm:w-7 sm:h-7 text-rose-400/40 absolute top-[44%] right-[7%] hidden sm:block animate-wonde-float"
              style={{ animationDelay: '0.9s' }}
            />
            <Star
              className="w-5 h-5 text-yellow-400/55 absolute top-[30%] left-[24%] animate-wonde-float"
              style={{ animationDelay: '0.2s' }}
            />
            <Sparkles
              className="w-5 h-5 text-amber-300/55 absolute bottom-[32%] right-[24%] animate-wonde-float"
              style={{ animationDelay: '0.5s' }}
            />
          </div>

          {/* Center Animated Wonde VIP Emblem */}
          <div className="relative flex flex-col items-center text-center space-y-5 z-20">
            <div
              className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/10 border border-amber-500/35 text-[11px] sm:text-xs font-semibold tracking-wider text-amber-300 animate-wonde-enter"
              style={{ animationDelay: '80ms' }}
            >
              <Clapperboard className="w-3.5 h-3.5 text-amber-400" />
              <span>VIP MOVIES • SERIES • ENTERTAINMENT</span>
            </div>

            <div className="relative w-32 h-32 sm:w-44 sm:h-44 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-amber-400/85 animate-wonde-shockwave pointer-events-none" />
              <div
                className="absolute inset-0 rounded-full border-yellow-300/60 animate-wonde-shockwave pointer-events-none"
                style={{ animationDelay: '0.35s' }}
              />
              <div className="absolute -inset-2.5 rounded-full border-2 border-dashed border-amber-500/35 animate-wonde-ring-reverse" />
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
                className="absolute -bottom-1 right-2 w-9 h-9 rounded-full bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 flex items-center justify-center shadow-xl border-2 border-slate-950 animate-wonde-enter"
                style={{ animationDelay: '350ms' }}
              >
                <Play className="w-4 h-4 fill-current ml-0.5" />
              </div>
            </div>

            <div className="space-y-1.5 animate-wonde-enter" style={{ animationDelay: '250ms' }}>
              <h1 className="text-3xl sm:text-4xl font-black tracking-wider bg-gradient-to-r from-amber-300 via-yellow-100 to-amber-500 bg-clip-text text-transparent animate-wonde-shimmer">
                WONDE VIP ADMIN
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 tracking-wide">
                🎬 የፊልምና የመዝናኛ ቻናሎች መቆጣጠሪያ • 49+ VIP Channels
              </p>
            </div>

            <div className="w-56 sm:w-72 space-y-1.5 animate-wonde-enter" style={{ animationDelay: '350ms' }}>
              <div className="flex items-center justify-between text-[10px] font-mono text-amber-300/90">
                <span>OPENING ADMIN PANEL</span>
                <span>{brandPct}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-slate-900 border border-slate-800 overflow-hidden">
                <div className="w-full h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-orange-500 animate-wonde-progress" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
