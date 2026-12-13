import React, { useMemo, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { AdTemplateId } from '../types';
import { ModularAdPayload, ModularNodeKey } from './swarmTypes';
import { getDemoAdBackdrop } from './demoAdBackdrops';

interface ModularWallAdProps {
  ad: ModularAdPayload | null;
  peelOpacity?: number;
  registerNodeRef: (key: ModularNodeKey, el: HTMLElement | null) => void;
  interactive?: boolean;
}

interface TemplateVisualSpec {
  panelBg: string;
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

  const [logoAspect, setLogoAspect] = useState(2);

  if (!ad || !spec) {
    return null;
  }

  const backdrop = getDemoAdBackdrop(ad.agentId, ad.sprayColor);

  const normalizedUrl = ad.url
    ? ad.url.startsWith('http://') || ad.url.startsWith('https://')
      ? ad.url
      : `https://${ad.url}`
    : 'https://hotseat.wall';

  const displayUrl = (ad.url || 'hotseat.wall').replace(/^https?:\/\//i, '').replace(/\/$/, '');

  return (
    <div
      className="relative w-full h-full select-none"
      style={{
        opacity: peelOpacity / 100,
      }}
    >
      {/* Roughens the panel edge like hand-painted paint; applied via .paint-edge */}
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <defs>
          <filter id="paint-edge">
            <feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves={2} seed={3} result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale={8} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <div className="relative w-full h-full min-h-[280px] flex flex-col justify-between p-6 sm:p-8 md:p-10">
        {/* NODE 1: Main ad backdrop / paint panel (hauling this away reveals bare bricks underneath!) */}
        <div
          ref={(el) => registerNodeRef('panel', el)}
          data-node="panel"
          style={{
            background: spec.panelBg,
            borderColor: spec.accentColor,
            boxShadow: `10px 10px 0 rgba(0,0,0,0.45), inset 0 0 80px ${spec.accentColor}22`,
            willChange: 'transform, opacity',
          }}
          className="absolute inset-1 sm:inset-2 z-20 overflow-hidden rounded-lg border-[3px] pointer-events-none paint-edge"
        >
          <div
            className="absolute inset-0 opacity-85"
            style={{ backgroundImage: backdrop?.image ?? spec.gridOverlay, backgroundSize: backdrop?.size }}
          />
        </div>

        {/* NODE 3 & 4: Corner structural accents */}
        <span
          ref={(el) => registerNodeRef('accent-tl', el)}
          data-node="accent"
          style={{
            borderColor: spec.accentColor,
            willChange: 'transform, opacity',
          }}
          className="absolute top-3 left-3 w-5 h-5 border-t-[3px] border-l-[3px] rounded-tl-sm z-[21] pointer-events-none"
        />
        <span
          ref={(el) => registerNodeRef('accent-br', el)}
          data-node="accent"
          style={{
            borderColor: spec.secondaryAccent,
            willChange: 'transform, opacity',
          }}
          className="absolute bottom-3 right-3 w-5 h-5 border-b-[3px] border-r-[3px] rounded-br-sm z-[21] pointer-events-none"
        />

        {/* MIDDLE ROW: logo card beside the headline on wide walls, stacked on narrow ones */}
        <div className="relative z-[22] flex-1 grid grid-cols-1 md:grid-cols-[auto_minmax(0,1fr)] content-center items-center gap-6 md:gap-10">
          {/* TOP HEADER ROW: Logo + Company Name */}
          <div className="relative z-[22] min-w-0 flex flex-col items-center md:items-start gap-2 text-center md:text-left">
            <div className="flex flex-col items-center md:items-start gap-2">
              {/* NODE 5: Startup logo / icon badge */}
              <img
                ref={(el) => registerNodeRef('logo', el)}
                data-node="logo"
                src={logoSrc}
                alt={`${ad.companyName} logo`}
                referrerPolicy="no-referrer"
                onLoad={(e) => setLogoAspect(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
                style={{
                  borderColor: spec.accentColor,
                  willChange: 'transform, opacity',
                  // Square logos get a taller plate; wide wordmarks keep the 25vh plate.
                  '--logo-aspect': logoAspect,
                  '--logo-h': 'min(34vh, max(25vh, calc(36rem / var(--logo-aspect))))',
                } as React.CSSProperties}
                className="h-24 sm:h-36 md:h-[var(--logo-h)] w-auto max-w-[min(26rem,100%)] md:w-[min(30rem,36vw,calc(var(--logo-h)*var(--logo-aspect)))] md:max-w-[min(30rem,36vw)] rounded-xl object-contain border-2 shadow-lg bg-white p-1.5 pointer-events-none"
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
                className="hidden sm:inline-block font-marker text-sm -rotate-2 opacity-70 pointer-events-none"
              >
                ${(ad.rateCentsPerMin / 100).toFixed(3)}/MIN WALL LEASE
              </span>
            )}
          </div>

          {/* CENTER TYPOGRAPHY: Main Headline & Subcopy */}
          <div className="relative z-[22] min-w-0 space-y-3 max-w-3xl">
            {/* NODE 2: Top highlight bar / stripe frame */}
            <span
              ref={(el) => registerNodeRef('highlight-bar', el)}
              data-node="highlight-bar"
              style={{
                backgroundColor: spec.accentColor,
                boxShadow: `0 0 18px ${spec.accentColor}66`,
                willChange: 'transform, opacity',
              }}
              className="relative z-[21] block h-1.5 w-16 sm:w-24 rounded-full pointer-events-none"
            />

            {/* NODE 7: Main Headline */}
            <h1
              ref={(el) => registerNodeRef('headline', el)}
              data-node="headline"
              style={{
                color: spec.headlineColor,
                willChange: 'transform, opacity',
              }}
              className={`font-stencil uppercase tracking-tight leading-[0.95] text-4xl sm:text-5xl md:text-[clamp(3rem,8vh,5.5rem)] text-balance pointer-events-none ${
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
              className="font-ui text-base sm:text-lg font-medium leading-snug max-w-2xl pointer-events-none"
            >
              {ad.copy}
            </p>

            {/* FOOTER CTA ROW: sits under the copy */}
            <div className="relative z-[22] flex flex-wrap items-center gap-3 pt-1">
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
      </div>
    </div>
  );
};
