import { useState } from 'react';
import { Cpu, Disc3, Gamepad2, Layers, Palette, Wrench } from 'lucide-react';
import type { CatalogItem } from '../types/ps3';

interface CoverArtProps {
  item: CatalogItem;
  className?: string;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const SECONDARY_ACCENTS = [
  '#38BDF8',
  '#A855F7',
  '#10B981',
  '#F59E0B',
  '#EC4899',
  '#6366F1',
];

export function CoverArt({ item, className = '' }: CoverArtProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (item.coverImage && !imgFailed) {
    return (
      <div className={`relative overflow-hidden bg-slate-900 ${className}`}>
        <img
          src={item.coverImage}
          alt={`${item.title} cover artwork`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#090D16]/85 via-transparent to-transparent"
        />
        <div
          dir="ltr"
          className="pointer-events-none absolute right-2.5 bottom-2 left-2.5 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-200/90 font-mono-tabular"
        >
          <span className="rounded bg-black/55 px-1.5 py-0.5">{item.systemLabel}</span>
          <span className="rounded bg-black/55 px-1.5 py-0.5">{item.titleId}</span>
        </div>
      </div>
    );
  }

  const seed = hashSeed(`${item.id}:${item.titleId}:${item.title}`);
  const secondary = SECONDARY_ACCENTS[seed % SECONDARY_ACCENTS.length];
  const angle = 115 + (seed % 50);
  const orbX = 18 + (seed % 64);
  const orbY = 18 + ((seed >>> 6) % 52);

  const Icon =
    item.category === 'apps'
      ? Wrench
      : item.category === 'retro'
      ? Gamepad2
      : item.category === 'classics'
      ? Disc3
      : item.category === 'themes'
      ? Palette
      : item.systemLabel.includes('System')
      ? Cpu
      : Layers;

  const badgeText =
    item.category === 'retro'
      ? 'RETRO CORE'
      : item.category === 'classics'
      ? 'PS CLASSICS'
      : item.category === 'apps'
      ? 'PS3 UTILITY'
      : item.category === 'themes'
      ? 'XMB THEME'
      : 'PS3 EDITION';

  return (
    <div
      className={`relative flex flex-col justify-between overflow-hidden bg-[#0E1525] p-4 ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at ${orbX}% ${orbY}%, ${item.coverAccent}42, transparent 58%), radial-gradient(circle at ${100 - orbX}% 88%, ${secondary}2E, transparent 52%), linear-gradient(${angle}deg, #131D33 0%, #090D16 100%)`,
      }}
    >
      {/* Subtle geometric PS3 box-art spine & wave motif */}
      <svg
        aria-hidden="true"
        viewBox="0 0 320 200"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
      >
        <path
          d={`M0,${110 + (seed % 35)} Q90,${60 + (seed % 30)} 180,${125 - (seed % 25)} T320,${95 + (seed % 30)} L320,200 L0,200 Z`}
          fill={item.coverAccent}
          fillOpacity="0.35"
        />
        <circle
          cx={40 + (seed % 240)}
          cy={35 + ((seed >>> 4) % 90)}
          r={24 + (seed % 26)}
          stroke={secondary}
          strokeOpacity="0.45"
          strokeWidth="1.5"
          fill="none"
        />
      </svg>

      {/* Top PS3 Box Header Strip */}
      <div
        dir="ltr"
        className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-semibold tracking-wide font-mono-tabular"
      >
        <span className="rounded bg-black/45 px-2 py-0.5 text-slate-200">{badgeText}</span>
        <span className="text-slate-300">
          {item.titleId} · {item.region}
        </span>
      </div>

      {/* Center Emblem + Cover Title */}
      <div className="relative z-10 my-auto flex flex-col items-center justify-center gap-2 py-2 text-center">
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl border border-white/15 bg-slate-950/75"
          style={{ color: item.coverAccent }}
        >
          <Icon className="h-6 w-6" aria-hidden="true" />
        </div>
        <div
          dir="ltr"
          className="line-clamp-1 max-w-[92%] text-xs font-bold tracking-tight text-white drop-shadow"
        >
          {item.title}
        </div>
      </div>

      {/* Bottom Spine Metadata */}
      <div
        dir="ltr"
        className="relative z-10 flex items-center justify-between border-t border-white/10 pt-2 text-[11px] text-slate-300"
      >
        <span className="truncate font-medium">{item.systemLabel}</span>
        <span className="font-mono-tabular shrink-0 text-slate-400">v{item.version}</span>
      </div>
    </div>
  );
}
