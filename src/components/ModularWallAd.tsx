import React, { useMemo } from 'react';
import { ExternalLink } from 'lucide-react';
import { AdTemplateId } from '../types';
import { ModularAdPayload, ModularNodeKey } from './swarmTypes';

interface ModularWallAdProps {
  ad: ModularAdPayload | null;
  peelOpacity?: number;
  registerNodeRef: (key: ModularNodeKey, el: HTMLElement | null) => void;
  interactive?: boolean;
}

interface TemplateVisualSpec {
  panelBg: string;
  panelBorder: string;
  panelShadow: string;
  headlineColor: string;
  copyColor: string;
  badgeBg: string;
  badgeText: string;
  badgeBorder: string;
  ctaBg: string;
  ctaText: string;
  accentColor: string;
  secondaryAccent: string;
  gridOverlay: string;
  isAngled?: boolean;
}

function getTemplateVisualSpec(
  templateId: AdTemplateId,
  sprayColor: string,
  accentColor: string
): TemplateVisualSpec {
  const neon = sprayColor && sprayColor !== '#FFFFFF' ? sprayColor : '#00F0FF';

  switch (templateId) {
    case 'SKATE_DECK':
      return {
        panelBg: 'linear-gradient(135deg, rgba(17, 21, 56, 0.94) 0%, rgba(11, 14, 34, 0.96) 100%)',
        panelBorder: '2.5px solid rgba(0, 240, 255, 0.55)',
        panelShadow: '0 18px 40px rgba(0, 0, 0, 0.55)',
        headlineColor: '#F8FAFC',
        copyColor: '#CBD5E1',
        badgeBg: '#00F0FF',
        badgeText: '#090D16',
        badgeBorder: '#090D16',
        ctaBg: '#FFE600',
        ctaText: '#090D16',
        accentColor: '#00F0FF',
        secondaryAccent: '#FFE600',
        gridOverlay: 'repeating-linear-gradient(-24deg, rgba(0,240,255,0.06) 0 18px, transparent 18px 36px)',
        isAngled: true,
      };
    case 'CROWN_TAG':
      return {
        panelBg: 'linear-gradient(160deg, rgba(255, 250, 238, 0.94) 0%, rgba(246, 237, 214, 0.94) 100%)',
        panelBorder: '3px solid #14171D',
        panelShadow: '8px 8px 0px #14171D',
        headlineColor: '#111318',
        copyColor: '#334155',
        badgeBg: '#FF4733',
        badgeText: '#FFFFFF',
        badgeBorder: '#14171D',
        ctaBg: '#14171D',
        ctaText: '#FFE66D',
        accentColor: '#FF4733',
        secondaryAccent: '#F59E0B',
        gridOverlay: 'radial-gradient(circle at 86% 18%, rgba(255,71,51,0.14), transparent 46%)',
      };
    case 'WHEATPASTE_POSTER':
      return {
        panelBg: 'linear-gradient(180deg, rgba(250, 246, 236, 0.96) 0%, rgba(241, 235, 222, 0.96) 100%)',
        panelBorder: '2.5px solid #181E2C',
        panelShadow: '0 16px 34px rgba(15, 23, 42, 0.35)',
        headlineColor: '#181E2C',
        copyColor: '#475569',
        badgeBg: '#A855F7',
        badgeText: '#FFFFFF',
        badgeBorder: '#181E2C',
        ctaBg: '#E11D48',
        ctaText: '#FFFFFF',
        accentColor: '#E11D48',
        secondaryAccent: '#A855F7',
        gridOverlay: 'linear-gradient(90deg, rgba(24,30,44,0.04) 1px, transparent 1px)',
      };
    case 'SPRAY_CLOUD':
      return {
        panelBg: 'linear-gradient(145deg, rgba(16, 23, 40, 0.95) 0%, rgba(26, 36, 62, 0.94) 100%)',
        panelBorder: '2.5px solid rgba(255, 90, 54, 0.65)',
        panelShadow: '0 18px 36px rgba(9, 13, 24, 0.5)',
        headlineColor: '#FFFFFF',
        copyColor: '#CBD5E1',
        badgeBg: '#FF5A36',
        badgeText: '#FFFFFF',
        badgeBorder: '#0B0F17',
        ctaBg: '#2563EB',
        ctaText: '#FFFFFF',
        accentColor: '#FF5A36',
        secondaryAccent: '#38BDF8',
        gridOverlay: 'radial-gradient(circle at 18% 82%, rgba(37,99,235,0.22), transparent 52%)',
      };
    case 'NEON_ARCADE':
      return {
        panelBg: 'linear-gradient(150deg, rgba(7, 34, 30, 0.95) 0%, rgba(5, 22, 20, 0.96) 100%)',
        panelBorder: '2.5px solid rgba(16, 185, 129, 0.65)',
        panelShadow: '0 18px 38px rgba(0, 0, 0, 0.56)',
        headlineColor: '#ECFDF5',
        copyColor: '#A7F3D0',
        badgeBg: '#10B981',
        badgeText: '#052E16',
        badgeBorder: '#052E16',
        ctaBg: '#34D399',
        ctaText: '#052E16',
        accentColor: '#10B981',
        secondaryAccent: '#A7F3D0',
        gridOverlay: 'radial-gradient(circle at 50% 0%, rgba(16,185,129,0.22), transparent 60%)',
      };
    case 'BOMB_BURST':
    default:
      return {
        panelBg: 'linear-gradient(145deg, rgba(13, 17, 26, 0.95) 0%, rgba(19, 24, 38, 0.96) 100%)',
        panelBorder: `2.5px solid ${neon}`,
        panelShadow: `0 18px 42px rgba(0, 0, 0, 0.58), 0 0 0 1px ${neon}33`,
        headlineColor: '#FFFFFF',
        copyColor: '#CBD5E1',
        badgeBg: neon,
        badgeText: '#0B0F17',
        badgeBorder: '#0B0F17',
        ctaBg: accentColor || '#FF2E93',
        ctaText: '#FFFFFF',
        accentColor: neon,
        secondaryAccent: accentColor || '#FFE600',
        gridOverlay: `radial-gradient(circle at 82% 20%, ${neon}26, transparent 48%)`,
      };
  }
}

function buildMonogramLogoDataUrl(companyName: string, bg: string, fg: string): string {
  const letters = (companyName || 'AI')
    .replace(/[^A-Z0-9]/gi, '')
    .slice(0, 2)
    .toUpperCase() || 'AI';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="88" height="88" viewBox="0 0 88 88"><rect width="88" height="88" rx="16" fill="${bg}"/><rect x="5" y="5" width="78" height="78" rx="12" fill="none" stroke="${fg}" stroke-width="3" stroke-opacity="0.35"/><text x="44" y="54" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-weight="900" font-size="34" letter-spacing="-1" fill="${fg}">${letters}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export const ModularWallAd: React.FC<ModularWallAdProps> = ({
  ad,
  peelOpacity = 100,
  registerNodeRef,
  interactive = true,
}) => {
  const spec = useMemo(
    () =>
      ad
        ? getTemplateVisualSpec(ad.templateId, ad.sprayColor, ad.accentColor)
        : null,
    [ad]
  );

  const logoSrc = useMemo(() => {
    if (!ad || !spec) return '';
    if (ad.logoDataUrl && ad.logoDataUrl.trim().length > 0) {
      return ad.logoDataUrl;
    }
    return buildMonogramLogoDataUrl(ad.companyName, spec.accentColor, spec.badgeText);
  }, [ad, spec]);

  if (!ad || !spec) {
    return null;
  }

  const normalizedUrl = ad.url
    ? ad.url.startsWith('http://') || ad.url.startsWith('https://')
      ? ad.url
      : `https://${ad.url}`
    : 'https://hotseat.wall';

  const displayUrl = (ad.url || 'hotseat.wall').replace(/^https?:\/\//i, '').replace(/\/$/, '');

  return (
    <div
      className="relative w-full max-w-[960px] mx-auto px-3 sm:px-6 py-4 select-none"
      style={{
        opacity: peelOpacity / 100,
      }}
    >
      <div className="relative w-full min-h-[250px] sm:min-h-[300px] md:min-h-[328px] flex flex-col justify-between p-6 sm:p-8 md:p-10">
        {/* NODE 1: Main ad backdrop / paint panel (hauling this away reveals bare bricks underneath!) */}
        <div
          ref={(el) => registerNodeRef('panel', el)}
          data-node="panel"
          style={{
            background: spec.panelBg,
            border: spec.panelBorder,
            boxShadow: spec.panelShadow,
            willChange: 'transform, opacity',
          }}
          className="absolute inset-0 rounded-xl overflow-hidden pointer-events-none transition-shadow duration-150"
        >
          <div
            className="absolute inset-0 opacity-85"
            style={{ backgroundImage: spec.gridOverlay }}
          />
        </div>

        {/* NODE 2: Top highlight bar / stripe frame */}
        <span
          ref={(el) => registerNodeRef('highlight-bar', el)}
          data-node="highlight-bar"
          style={{
            backgroundColor: spec.accentColor,
            boxShadow: `0 0 18px ${spec.accentColor}66`,
            willChange: 'transform, opacity',
          }}
          className="relative z-[2] block h-1.5 w-24 sm:w-36 rounded-full pointer-events-none"
        />

        {/* NODE 3 & 4: Corner structural accents */}
        <span
          ref={(el) => registerNodeRef('accent-tl', el)}
          data-node="accent"
          style={{
            borderColor: spec.accentColor,
            willChange: 'transform, opacity',
          }}
          className="absolute top-3 left-3 w-5 h-5 border-t-[3px] border-l-[3px] rounded-tl-sm z-[2] pointer-events-none"
        />
        <span
          ref={(el) => registerNodeRef('accent-br', el)}
          data-node="accent"
          style={{
            borderColor: spec.secondaryAccent,
            willChange: 'transform, opacity',
          }}
          className="absolute bottom-3 right-3 w-5 h-5 border-b-[3px] border-r-[3px] rounded-br-sm z-[2] pointer-events-none"
        />

        {/* TOP HEADER ROW: Logo + Promo Badge */}
        <div className="relative z-[3] flex flex-wrap items-center justify-between gap-3 mt-3">
          <div className="flex items-center gap-3.5">
            {/* NODE 5: Startup logo / icon badge */}
            <img
              ref={(el) => registerNodeRef('logo', el)}
              data-node="logo"
              src={logoSrc}
              alt={`${ad.companyName} logo`}
              referrerPolicy="no-referrer"
              style={{
                borderColor: spec.accentColor,
                willChange: 'transform, opacity',
              }}
              className="w-11 h-11 sm:w-14 sm:h-14 rounded-xl object-cover border-2 shadow-lg bg-slate-900 pointer-events-none"
            />

            {/* NODE 6: Promo badge / pill */}
            <span
              ref={(el) => registerNodeRef('badge', el)}
              data-node="badge"
              style={{
                backgroundColor: spec.badgeBg,
                color: spec.badgeText,
                borderColor: spec.badgeBorder,
                willChange: 'transform, opacity',
              }}
              className="inline-flex items-center gap-2 px-3 py-1 rounded-md border-2 font-mono text-[11px] sm:text-xs font-extrabold uppercase tracking-[0.12em] shadow-sm pointer-events-none"
            >
              <span
                className="w-1.5 h-1.5 rounded-full bg-current opacity-85"
              />
              <span>{ad.companyName} · AI • LIVE</span>
            </span>
          </div>

          {ad.rateCentsPerMin !== undefined && (
            <span
              style={{ color: spec.copyColor }}
              className="hidden sm:inline-block font-mono text-xs font-bold tabular-nums opacity-75 pointer-events-none"
            >
              ${(ad.rateCentsPerMin / 100).toFixed(3)}/MIN WALL LEASE
            </span>
          )}
        </div>

        {/* CENTER TYPOGRAPHY: Main Headline & Subcopy */}
        <div className="relative z-[3] my-4 sm:my-5 space-y-2.5 max-w-3xl">
          {/* NODE 7: Main Headline */}
          <h1
            ref={(el) => registerNodeRef('headline', el)}
            data-node="headline"
            style={{
              color: spec.headlineColor,
              willChange: 'transform, opacity',
            }}
            className={`font-display font-black uppercase tracking-tight leading-[0.95] text-3xl sm:text-5xl md:text-[54px] text-balance pointer-events-none ${
              spec.isAngled ? '-skew-x-3' : ''
            }`}
          >
            {ad.headline}
          </h1>

          {/* NODE 8: Tagline / Subcopy */}
          <p
            ref={(el) => registerNodeRef('copy', el)}
            data-node="copy"
            style={{
              color: spec.copyColor,
              willChange: 'transform, opacity',
            }}
            className="font-ui text-sm sm:text-base font-medium leading-snug max-w-2xl pointer-events-none"
          >
            {ad.copy}
          </p>
        </div>

        {/* FOOTER CTA ROW */}
        <div className="relative z-[3] flex items-center justify-between gap-3">
          {/* NODE 9: Call-to-action button / URL */}
          <a
            ref={(el) => registerNodeRef('cta', el)}
            data-node="cta"
            href={normalizedUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (!interactive) e.preventDefault();
            }}
            style={{
              backgroundColor: spec.ctaBg,
              color: spec.ctaText,
              willChange: 'transform, opacity',
            }}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg font-mono text-xs sm:text-sm font-extrabold tracking-tight shadow-md transition-transform hover:scale-[1.03] ${
              interactive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
            }`}
          >
            <span>{displayUrl}</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>

          {ad.displacedByCompany && (
            <span
              style={{ color: spec.copyColor }}
              className="font-mono text-[11px] uppercase tracking-wider opacity-70 pointer-events-none"
            >
              CLAIMING #1 SPOT
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
