import React from 'react';
import type { GameType } from '../../types.js';

interface HomeBoardPreviewProps {
  game: GameType;
  className?: string;
}

/**
 * Lightweight, crisp SVG board artwork for the Home screen hero & desktop showcase.
 * Zero external image requests, adapts cleanly to light/dark theme tokens.
 */
export const HomeBoardPreview: React.FC<HomeBoardPreviewProps> = ({ game, className }) => {
  if (game === 'snakes_and_ladders') {
    return (
      <svg
        className={className}
        viewBox="0 0 180 180"
        fill="none"
        aria-hidden="true"
      >
        <rect
          x="3"
          y="3"
          width="174"
          height="174"
          rx="18"
          fill="var(--board-surface, #f2eee4)"
          stroke="#18181b"
          strokeWidth="3.5"
        />
        {/* 5x5 stylized mini grid */}
        <g clipPath="url(#snl-prev-clip)">
          <defs>
            <clipPath id="snl-prev-clip">
              <rect x="10" y="10" width="160" height="160" rx="12" />
            </clipPath>
          </defs>
          {[0, 1, 2, 3, 4].map((r) =>
            [0, 1, 2, 3, 4].map((c) => {
              const idx = (r * 5 + c) % 5;
              const fills = [
                'var(--snl-tile-a, #fffbeb)',
                'var(--snl-tile-b, #fef3c7)',
                'var(--snl-tile-c, #ecfdf5)',
                'var(--snl-tile-d, #eff6ff)',
                'var(--snl-tile-e, #fdf2f8)',
              ];
              const isFinish = r === 0 && c === 0;
              const isStart = r === 4 && c === 0;
              return (
                <rect
                  key={`${r}-${c}`}
                  x={10 + c * 32}
                  y={10 + r * 32}
                  width="32"
                  height="32"
                  fill={isFinish ? '#fde047' : isStart ? '#bbf7d0' : fills[idx]}
                  stroke="var(--snl-grid-stroke, rgba(17,17,20,0.16))"
                  strokeWidth="1.2"
                />
              );
            }),
          )}

          {/* Mini wooden ladder */}
          <g stroke="#92400e" strokeWidth="3.2" strokeLinecap="round">
            <line x1="56" y1="154" x2="108" y2="54" />
            <line x1="69" y1="158" x2="121" y2="58" />
            <line x1="61" y1="142" x2="74" y2="146" strokeWidth="2.4" />
            <line x1="72" y1="120" x2="85" y2="124" strokeWidth="2.4" />
            <line x1="84" y1="98" x2="97" y2="102" strokeWidth="2.4" />
            <line x1="96" y1="76" x2="109" y2="80" strokeWidth="2.4" />
          </g>

          {/* Stylized arcade snake */}
          <path
            d="M 142 32 C 166 56, 110 78, 138 108 C 154 126, 128 144, 108 152"
            stroke="#18181b"
            strokeWidth="10"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 142 32 C 166 56, 110 78, 138 108 C 154 126, 128 144, 108 152"
            stroke="#ff5c6c"
            strokeWidth="6.5"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="142" cy="31" r="6.5" fill="#ff5c6c" stroke="#18181b" strokeWidth="2" />
          <circle cx="140" cy="29.5" r="1.4" fill="#18181b" />
          <circle cx="144.5" cy="29.5" r="1.4" fill="#18181b" />

          {/* Second emerald snake */}
          <path
            d="M 52 54 C 30 74, 62 96, 36 122"
            stroke="#18181b"
            strokeWidth="8.5"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M 52 54 C 30 74, 62 96, 36 122"
            stroke="#2ec971"
            strokeWidth="5.2"
            strokeLinecap="round"
            fill="none"
          />
          <circle cx="52" cy="53" r="5.5" fill="#2ec971" stroke="#18181b" strokeWidth="1.8" />

          {/* Crown on 100 */}
          <path
            d="M 18 29 L 21 19 L 26 24 L 31 19 L 34 29 Z"
            fill="#18181b"
          />

          {/* Mini pawns */}
          <g>
            <circle cx="26" cy="153" r="8" fill="#22a7f2" stroke="#18181b" strokeWidth="2.2" />
            <circle cx="24" cy="150.5" r="2.2" fill="rgba(255,255,255,0.65)" />
            <circle cx="90" cy="88" r="8" fill="#ffc933" stroke="#18181b" strokeWidth="2.2" />
            <circle cx="88" cy="85.5" r="2.2" fill="rgba(255,255,255,0.7)" />
          </g>
        </g>
        <rect
          x="10"
          y="10"
          width="160"
          height="160"
          rx="12"
          stroke="#18181b"
          strokeWidth="2.2"
        />
      </svg>
    );
  }

  return (
    <svg
      className={className}
      viewBox="0 0 180 180"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="3"
        y="3"
        width="174"
        height="174"
        rx="18"
        fill="var(--board-surface, #f2eee4)"
        stroke="#18181b"
        strokeWidth="3.5"
      />
      <g clipPath="url(#ludo-prev-clip)">
        <defs>
          <clipPath id="ludo-prev-clip">
            <rect x="10" y="10" width="160" height="160" rx="12" />
          </clipPath>
        </defs>

        {/* Cross tracks */}
        <rect x="74" y="10" width="32" height="160" fill="var(--surface, #ffffff)" />
        <rect x="10" y="74" width="160" height="32" fill="var(--surface, #ffffff)" />

        {/* Home stretch lanes */}
        <rect x="85" y="21" width="10" height="53" fill="#2ec971" />
        <rect x="85" y="106" width="10" height="53" fill="#22a7f2" />
        <rect x="21" y="85" width="53" height="10" fill="#ff5c6c" />
        <rect x="106" y="85" width="53" height="10" fill="#ffc933" />

        {/* 4 Corner Yards */}
        {/* Top-Left Red */}
        <rect x="10" y="10" width="64" height="64" fill="#ff5c6c" stroke="#18181b" strokeWidth="2" />
        <rect x="20" y="20" width="44" height="44" rx="10" fill="#ffffff" stroke="#18181b" strokeWidth="1.8" />
        <circle cx="33" cy="33" r="6" fill="#ff5c6c" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="51" cy="33" r="6" fill="#ff5c6c" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="33" cy="51" r="6" fill="#ff5c6c" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="51" cy="51" r="6" fill="#ff5c6c" stroke="#18181b" strokeWidth="1.6" />

        {/* Top-Right Green */}
        <rect x="106" y="10" width="64" height="64" fill="#2ec971" stroke="#18181b" strokeWidth="2" />
        <rect x="116" y="20" width="44" height="44" rx="10" fill="#ffffff" stroke="#18181b" strokeWidth="1.8" />
        <circle cx="129" cy="33" r="6" fill="#2ec971" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="147" cy="33" r="6" fill="#2ec971" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="129" cy="51" r="6" fill="#2ec971" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="147" cy="51" r="6" fill="#2ec971" stroke="#18181b" strokeWidth="1.6" />

        {/* Bottom-Left Blue */}
        <rect x="10" y="106" width="64" height="64" fill="#22a7f2" stroke="#18181b" strokeWidth="2" />
        <rect x="20" y="116" width="44" height="44" rx="10" fill="#ffffff" stroke="#18181b" strokeWidth="1.8" />
        <circle cx="33" cy="129" r="6" fill="#22a7f2" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="51" cy="129" r="6" fill="#22a7f2" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="33" cy="147" r="6" fill="#22a7f2" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="51" cy="147" r="6" fill="#22a7f2" stroke="#18181b" strokeWidth="1.6" />

        {/* Bottom-Right Yellow */}
        <rect x="106" y="106" width="64" height="64" fill="#ffc933" stroke="#18181b" strokeWidth="2" />
        <rect x="116" y="116" width="44" height="44" rx="10" fill="#ffffff" stroke="#18181b" strokeWidth="1.8" />
        <circle cx="129" cy="129" r="6" fill="#ffc933" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="147" cy="129" r="6" fill="#ffc933" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="129" cy="147" r="6" fill="#ffc933" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="147" cy="147" r="6" fill="#ffc933" stroke="#18181b" strokeWidth="1.6" />

        {/* Center Finish Triangles */}
        <polygon points="74,74 106,74 90,90" fill="#2ec971" stroke="#18181b" strokeWidth="1.6" />
        <polygon points="106,74 106,106 90,90" fill="#ffc933" stroke="#18181b" strokeWidth="1.6" />
        <polygon points="74,106 106,106 90,90" fill="#22a7f2" stroke="#18181b" strokeWidth="1.6" />
        <polygon points="74,74 74,106 90,90" fill="#ff5c6c" stroke="#18181b" strokeWidth="1.6" />
        <circle cx="90" cy="90" r="6.5" fill="#18181b" />
        <circle cx="90" cy="90" r="3" fill="#c8ff00" />
      </g>
      <rect
        x="10"
        y="10"
        width="160"
        height="160"
        rx="12"
        stroke="#18181b"
        strokeWidth="2.2"
      />
    </svg>
  );
};
