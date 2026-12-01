'use client';

import React from 'react';

interface WindowControlsProps {
  isMaximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export default function WindowControls({
  isMaximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: WindowControlsProps) {
  return (
    <div
      className="inline-flex items-center rounded-xl border border-white/10 bg-white/[0.04] backdrop-blur-md overflow-hidden shrink-0 shadow-inner"
      aria-label="Window controls"
    >
      {/* Minimize (—) */}
      <button
        type="button"
        onClick={onMinimize}
        title="Minimize"
        aria-label="Minimize window"
        className="w-9 sm:w-10 h-9 flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white active:bg-white/15 transition-colors"
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <line x1="3" y1="8" x2="13" y2="8" />
        </svg>
      </button>

      {/* Maximize / Restore (❐) */}
      <button
        type="button"
        onClick={onToggleMaximize}
        title={isMaximized ? 'Restore size' : 'Maximize'}
        aria-label={isMaximized ? 'Restore window size' : 'Maximize window'}
        className="w-9 sm:w-10 h-9 flex items-center justify-center text-slate-300 hover:bg-white/10 hover:text-white active:bg-white/15 transition-colors border-x border-white/10"
      >
        {isMaximized ? (
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          >
            <rect x="2.5" y="5" width="8.5" height="8.5" rx="1" />
            <path d="M5.5 5V3.5a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H11" />
          </svg>
        ) : (
          <svg
            width="13"
            height="13"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          >
            <rect x="3" y="3" width="10" height="10" rx="1.2" />
          </svg>
        )}
      </button>

      {/* Close (×) */}
      <button
        type="button"
        onClick={onClose}
        title="Close"
        aria-label="Close window"
        className="w-9 sm:w-10 h-9 flex items-center justify-center text-slate-300 hover:bg-rose-600 hover:text-white active:bg-rose-700 transition-colors"
      >
        <svg
          width="13"
          height="13"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        >
          <line x1="3.5" y1="3.5" x2="12.5" y2="12.5" />
          <line x1="12.5" y1="3.5" x2="3.5" y2="12.5" />
        </svg>
      </button>
    </div>
  );
}
