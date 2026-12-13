import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  ArenaSnapshot,
  WallLayer,
  AgentRecord,
  AdTemplateId,
} from '../types';
import { CartoonAdArtwork } from './CartoonAdArtwork';
import { ModularWallAd } from './ModularWallAd';
import { SwarmStageOverlay, wallLayerToModularPayload } from './SwarmStageOverlay';
import {
  ModularAdPayload,
  ModularNodeKey,
  SwarmTakeoverPhase,
  assignBotNeonColor,
} from './swarmTypes';
import { TinySidewalkCrowd } from './TinySidewalkCrowd';
import {
  Zap,
  Sparkles,
  Volume2,
  VolumeX,
  Users,
  Crosshair,
  SprayCan,
  Crown,
  Flame,
  Plus,
  ImagePlus,
  Swords,
} from 'lucide-react';

import { UserAccount } from './BackwallControlPage';
import { TourProgress, TOUR_DONE_STEP, TOUR_TOTAL } from './OnboardingTour';

export type PageRoute = 'wall' | 'war-room' | 'studio' | 'ledger' | 'publishers' | 'embed';
export type ThemePreference = 'system' | 'light' | 'dark';

const WALL_PHOTO_STORAGE_KEY = 'hotseat_wall_photo_v1';
const WALL_PHOTO_MAX_PX = 1920;

interface GraffitiWallStageProps {
  snapshot: ArenaSnapshot;
  userAccount: UserAccount | null;
  selectedManualAgentId: string;
  onSelectManualAgentId: (id: string) => void;
  onManualTakeover: (
    agentId: string,
    templateIdOverride?: AdTemplateId,
    logoDataUrlOverride?: string
  ) => Promise<void>;
  onUpdateHolderLogo?: (
    agentId: string,
    logoDataUrl: string,
    templateId?: AdTemplateId
  ) => Promise<void>;
  onTriggerBiddingWar: () => Promise<void>;
  onFastForwardCooling: (minutes: number) => Promise<void>;
  onActivateKillSwitch: () => Promise<void>;
  onRequestCommentary: () => Promise<void>;
  onAddCrowd?: (count: number) => Promise<void>;
  onNavigateBrick: (page: PageRoute) => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isEmbedMode?: boolean;
  onboardingStep?: number;
  onAdvanceOnboarding?: (nextStep: number) => void;
  onStartOnboarding?: () => void;
}

interface IvyLeafSpec {
  x: number;
  y: number;
  scale: number;
  rot: number;
  tone: 0 | 1 | 2 | 3;
  flutter?: boolean;
}

/**
 * Detailed hand-inked multi-lobed botanical ivy leaf with central & lateral veins.
 */
const BotanicalIvyLeaf: React.FC<{
  leaf: IvyLeafSpec;
  isDarkMode: boolean;
  lightsOn: boolean;
}> = ({ leaf, isDarkMode, lightsOn }) => {
  const dayPalette = ['#3B7A31', '#4E9440', '#65B054', '#7EC86B'];
  const nightLitPalette = ['#265326', '#336B31', '#44853F', '#589E50'];
  const nightDimPalette = ['#18351B', '#214624', '#2B572E', '#366939'];

  const palette = isDarkMode
    ? lightsOn
      ? nightLitPalette
      : nightDimPalette
    : dayPalette;

  const fill = palette[leaf.tone];
  const veinStroke = isDarkMode ? '#102412' : '#254D1F';
  const highlightColor = isDarkMode && lightsOn ? '#A8E070' : '#9EE387';

  return (
    <g transform={`translate(${leaf.x}, ${leaf.y}) rotate(${leaf.rot}) scale(${leaf.scale})`}>
      <g className={leaf.flutter ? 'animate-leaf-flutter' : undefined}>
        <path
          d="M 0,0
             C -4,-2 -11,-1 -15,4
             C -12,6 -10,9 -13,13
             C -8,13 -5,15 -6,20
             C -2,18 0,22 0,25
             C 0,22 2,18 6,20
             C 5,15 8,13 13,13
             C 10,9 12,6 15,4
             C 11,-1 4,-2 0,0 Z"
          fill={fill}
          stroke="#162016"
          strokeWidth="1.9"
          strokeLinejoin="round"
        />
        <path
          d="M -1,2 C -5,1 -9,2 -12,5"
          fill="none"
          stroke={highlightColor}
          strokeWidth="1.1"
          strokeLinecap="round"
          opacity="0.65"
        />
        <path
          d="M 0,1 L 0,21 M 0,6 L -8,10 M 0,6 L 8,10 M 0,12 L -5,16 M 0,12 L 5,16"
          fill="none"
          stroke={veinStroke}
          strokeWidth="1.15"
          strokeLinecap="round"
          opacity="0.75"
        />
      </g>
    </g>
  );
};

const LEFT_CANOPY_LEAVES: IvyLeafSpec[] = [
  { x: 132, y: -4, scale: 1.55, rot: -28, tone: 0 },
  { x: 158, y: -6, scale: 1.65, rot: -8, tone: 1, flutter: true },
  { x: 186, y: -4, scale: 1.6, rot: 14, tone: 2 },
  { x: 215, y: -5, scale: 1.5, rot: 26, tone: 0, flutter: true },
  { x: 242, y: -2, scale: 1.35, rot: 36, tone: 1 },
  { x: 144, y: 14, scale: 1.45, rot: -22, tone: 2, flutter: true },
  { x: 172, y: 18, scale: 1.55, rot: 6, tone: 3 },
  { x: 202, y: 16, scale: 1.45, rot: -12, tone: 1, flutter: true },
  { x: 228, y: 20, scale: 1.3, rot: 22, tone: 2 },
  { x: 156, y: 38, scale: 1.35, rot: -16, tone: 0 },
  { x: 184, y: 42, scale: 1.4, rot: 18, tone: 2, flutter: true },
  { x: 212, y: 40, scale: 1.25, rot: -14, tone: 3 },
];

const LEFT_VINE_A_LEAVES: IvyLeafSpec[] = [
  { x: 146, y: 58, scale: 1.28, rot: 25, tone: 1, flutter: true },
  { x: 135, y: 82, scale: 1.22, rot: -24, tone: 2 },
  { x: 148, y: 104, scale: 1.18, rot: 18, tone: 3, flutter: true },
  { x: 128, y: 128, scale: 1.12, rot: -28, tone: 1 },
  { x: 136, y: 154, scale: 1.08, rot: 22, tone: 2, flutter: true },
  { x: 118, y: 180, scale: 1.02, rot: -20, tone: 0 },
  { x: 126, y: 206, scale: 0.96, rot: 16, tone: 3, flutter: true },
  { x: 108, y: 232, scale: 0.9, rot: -24, tone: 2 },
  { x: 115, y: 258, scale: 0.85, rot: 18, tone: 1, flutter: true },
  { x: 98, y: 284, scale: 0.78, rot: -15, tone: 3 },
  { x: 102, y: 308, scale: 0.72, rot: 12, tone: 2, flutter: true },
];

const LEFT_VINE_B_LEAVES: IvyLeafSpec[] = [
  { x: 178, y: 64, scale: 1.26, rot: -18, tone: 0 },
  { x: 192, y: 88, scale: 1.2, rot: 24, tone: 2, flutter: true },
  { x: 174, y: 114, scale: 1.15, rot: -20, tone: 3 },
  { x: 186, y: 142, scale: 1.08, rot: 16, tone: 1, flutter: true },
  { x: 168, y: 168, scale: 1.02, rot: -22, tone: 2 },
  { x: 178, y: 196, scale: 0.94, rot: 20, tone: 3, flutter: true },
  { x: 164, y: 224, scale: 0.86, rot: -14, tone: 1 },
  { x: 170, y: 248, scale: 0.76, rot: 8, tone: 2, flutter: true },
];

const LEFT_VINE_C_LEAVES: IvyLeafSpec[] = [
  { x: 226, y: 54, scale: 1.22, rot: 26, tone: 1, flutter: true },
  { x: 214, y: 82, scale: 1.14, rot: -22, tone: 3 },
  { x: 232, y: 108, scale: 1.06, rot: 18, tone: 2, flutter: true },
  { x: 218, y: 136, scale: 0.96, rot: -18, tone: 0 },
  { x: 228, y: 162, scale: 0.88, rot: 15, tone: 3, flutter: true },
  { x: 220, y: 188, scale: 0.78, rot: -10, tone: 2 },
];

const RIGHT_VINE_LEAVES: IvyLeafSpec[] = [
  { x: 894, y: -4, scale: 1.48, rot: -24, tone: 0 },
  { x: 920, y: -6, scale: 1.55, rot: 8, tone: 2, flutter: true },
  { x: 946, y: -3, scale: 1.42, rot: 28, tone: 1 },
  { x: 906, y: 18, scale: 1.35, rot: -18, tone: 3, flutter: true },
  { x: 932, y: 22, scale: 1.3, rot: 20, tone: 1 },
  { x: 912, y: 46, scale: 1.2, rot: -22, tone: 2, flutter: true },
  { x: 928, y: 72, scale: 1.14, rot: 24, tone: 0 },
  { x: 906, y: 98, scale: 1.06, rot: -20, tone: 3, flutter: true },
  { x: 922, y: 124, scale: 0.98, rot: 18, tone: 2 },
  { x: 904, y: 150, scale: 0.9, rot: -16, tone: 1, flutter: true },
  { x: 916, y: 176, scale: 0.82, rot: 14, tone: 3 },
  { x: 908, y: 198, scale: 0.72, rot: -8, tone: 2, flutter: true },
];

export const GraffitiWallStage: React.FC<GraffitiWallStageProps> = ({
  snapshot,
  userAccount,
  selectedManualAgentId,
  onSelectManualAgentId,
  onManualTakeover,
  onUpdateHolderLogo,
  onTriggerBiddingWar,
  onFastForwardCooling,
  onActivateKillSwitch,
  onRequestCommentary,
  onAddCrowd,
  onNavigateBrick,
  soundEnabled,
  onToggleSound,
  isEmbedMode = false,
  onboardingStep = 0,
  onAdvanceOnboarding,
  onStartOnboarding,
}) => {
  const { billboard, wallLayers, agents } = snapshot;

  // Daylight only — no dark mode, no lamps.
  const isDarkMode = false;
  const lightsOn = false;

  const [inspectedLayer, setInspectedLayer] = useState<WallLayer | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState<AdTemplateId>('BOMB_BURST');
  const [customLogoDataUrl, setCustomLogoDataUrl] = useState<string>('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  // Wall photo: a JPEG data URL shown behind the ads. Kept in this browser only.
  const [wallPhotoUrl, setWallPhotoUrl] = useState<string>(
    () => window.localStorage.getItem(WALL_PHOTO_STORAGE_KEY) ?? ''
  );

  useEffect(() => {
    try {
      if (wallPhotoUrl) window.localStorage.setItem(WALL_PHOTO_STORAGE_KEY, wallPhotoUrl);
      else window.localStorage.removeItem(WALL_PHOTO_STORAGE_KEY);
    } catch {
      /* Storage full or blocked: the photo lasts for this session only. */
    }
  }, [wallPhotoUrl]);

  const handleWallPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, WALL_PHOTO_MAX_PX / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        // JPEG has no alpha: paint white first so transparent PNGs don't come out black.
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setWallPhotoUrl(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => window.alert('Could not read that image. Try a JPG or PNG.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const stageRef = useRef<HTMLDivElement | null>(null);
  const adBoundsRef = useRef<HTMLDivElement | null>(null);
  const nodeElementsRef = useRef<Partial<Record<ModularNodeKey, HTMLElement | null>>>({});
  const incomingBoundsRef = useRef<HTMLDivElement | null>(null);
  const incomingNodeElementsRef = useRef<Partial<Record<ModularNodeKey, HTMLElement | null>>>({});

  const registerNodeRef = useCallback((key: ModularNodeKey, el: HTMLElement | null) => {
    nodeElementsRef.current[key] = el;
  }, []);

  const registerIncomingNodeRef = useCallback((key: ModularNodeKey, el: HTMLElement | null) => {
    incomingNodeElementsRef.current[key] = el;
  }, []);

  const topLayer = wallLayers.length > 0 ? wallLayers[wallLayers.length - 1] : null;
  // Incoming ad = newest layer. Mounted hidden under the displayed ad; the swarm reveals it block by block.
  const topLayerAd = useMemo(
    () => (topLayer ? wallLayerToModularPayload(topLayer, agents) : null),
    [topLayer, agents]
  );

  const [displayedAd, setDisplayedAd] = useState<ModularAdPayload | null>(() => {
    if (billboard.isKillSwitchActive || !topLayer) return null;
    return wallLayerToModularPayload(topLayer, agents);
  });
  const [swarmPhase, setSwarmPhase] = useState<SwarmTakeoverPhase>('idle');
  const [swarmWinnerName, setSwarmWinnerName] = useState<string | null>(null);

  const handlePhaseChange = useCallback(
    (phase: SwarmTakeoverPhase, winnerName: string | null) => {
      setSwarmPhase(phase);
      setSwarmWinnerName(winnerName);
    },
    []
  );

  // Deterministic 22 courses of staggered cartoon bricks shared between the base wall AND the over-paint mortar overlay!
  const brickCourses = useMemo(() => {
    const rows: Array<{
      rowIdx: number;
      y: number;
      h: number;
      bricks: Array<{
        x: number;
        w: number;
        toneIdx: number;
        hasHatch: boolean;
        hasCrumb: boolean;
        seamJitter: number;
      }>;
    }> = [];

    const wallLeft = 54;
    const wallRight = 1386;
    const rowH = 34;
    const totalRows = 22;

    for (let r = 0; r < totalRows; r++) {
      const y = 14 + r * rowH;
      let curX = wallLeft;
      const isOdd = r % 2 === 1;
      const bricks: Array<{
        x: number;
        w: number;
        toneIdx: number;
        hasHatch: boolean;
        hasCrumb: boolean;
        seamJitter: number;
      }> = [];

      let col = 0;
      while (curX < wallRight) {
        const seed = (r * 37 + col * 19) % 29;
        const baseW = col === 0 && isOdd ? 54 : 104 + ((seed % 5) - 2) * 4;
        const w = Math.min(baseW, wallRight - curX);
        const toneIdx = (r * 7 + col * 13 + seed) % 5;
        const hasHatch = seed === 3 || seed === 17;
        const hasCrumb = seed === 11 || seed === 23;
        const seamJitter = (seed % 3) - 1;

        bricks.push({
          x: curX,
          w,
          toneIdx,
          hasHatch,
          hasCrumb,
          seamJitter,
        });
        curX += w;
        col++;
      }

      rows.push({ rowIdx: r, y, h: rowH, bricks });
    }
    return rows;
  }, []);

  // Maintain a persistent array of whited-out remnants whenever an ad is displaced or buffed
  const [whitedOutArchive, setWhitedOutArchive] = useState<WallLayer[]>(() =>
    wallLayers.length > 1 ? wallLayers.slice(0, -1) : []
  );

  useEffect(() => {
    const displacedFromServer =
      billboard.isKillSwitchActive ? wallLayers : wallLayers.slice(0, -1);
    if (displacedFromServer.length === 0) return;

    setWhitedOutArchive((prev) => {
      const byId = new Map<string, WallLayer>();
      for (const item of prev) byId.set(item.id, item);
      for (const item of displacedFromServer) byId.set(item.id, item);
      return Array.from(byId.values())
        .filter((l) => billboard.isKillSwitchActive || l.id !== topLayer?.id)
        .sort((a, b) => a.layerIndex - b.layerIndex)
        .slice(-8);
    });
  }, [wallLayers, topLayer?.id, billboard.isKillSwitchActive]);

  // Compute the ordered `fadedRemnants` array (oldest at bottom -> newest right beneath top layer)
  // with strictly decreasing opacity and whitewashed blend mode effect
  const fadedRemnants = useMemo(() => {
    if (swarmPhase !== 'idle') {
      return [];
    }
    const recent = whitedOutArchive.slice(-6);
    const total = recent.length;
    return recent.map((layer, index) => {
      const remnantAge = total - index;
      const decreasingOpacity = Math.max(0.05, 0.14 - (remnantAge - 1) * 0.02);
      const scale = Math.max(0.66, 0.86 - (remnantAge - 1) * 0.032);
      const whitewashBlendMode: React.CSSProperties['mixBlendMode'] = isDarkMode
        ? 'screen'
        : 'luminosity';

      return {
        layer,
        remnantAge,
        decreasingOpacity,
        scale,
        whitewashBlendMode,
      };
    });
  }, [whitedOutArchive, isDarkMode, swarmPhase]);

  // Lease bar drains on the compositor (CSS scaleX); a JS clock here re-rendered the whole stage 4x/sec.
  const totalLeaseMs = Math.max(1, billboard.expiresAtMs - billboard.startedAtMs);
  const leaseBarStyle: React.CSSProperties = billboard.currentHolderAgentId
    ? {
        animation: `leaseDrain ${totalLeaseMs}ms linear ${billboard.startedAtMs - Date.now()}ms forwards`,
      }
    : { transform: 'scaleX(0)' };

  const eligibleManualAgents = agents.filter((a) => a.moderationStatus === 'approved');
  const activeSelectedAgent: AgentRecord | undefined =
    eligibleManualAgents.find((a) => a.id === selectedManualAgentId) || eligibleManualAgents[0];

  const handleAction = async (key: string, fn: () => Promise<void>) => {
    if (busyAction) return;
    setBusyAction(key);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  const WALL_REMNANT_SLOTS = [
    { x: -5, y: -4, rot: -1.6 },
    { x: 5, y: -4, rot: 1.5 },
    { x: -4, y: 4, rot: 1.2 },
    { x: 4, y: 4, rot: -1.4 },
    { x: -2, y: -5, rot: 0.9 },
    { x: 2, y: 5, rot: -1.0 },
  ];

  // Multi-agent Rival Blitz: triggers 2 back-to-back rival snipes so spectators watch preemption & swarm choreography!
  const handleRivalBlitzWave = async () => {
    await onTriggerBiddingWar();
    setTimeout(() => {
      onTriggerBiddingWar().catch(() => {});
    }, 2150);
  };

  // Exact 10-to-1 Viewer-to-Tiny-Person Telemetry
  const totalViews = billboard.totalWallViewsCount || 0;
  const tinyPeopleCount = Math.min(80, Math.max(1, Math.floor(totalViews / 10)));

  const dayBrickTones = ['#F9F8F3', '#F2F0E8', '#FFFFFF', '#ECE9DF', '#F6F4EC'];
  const nightBrickTones = ['#1C2333', '#171D2B', '#21293B', '#151B27', '#1E2637'];
  const activeBrickPalette = isDarkMode ? nightBrickTones : dayBrickTones;
  const mortarColor = isDarkMode ? '#0D111A' : '#C5C0B5';
  const brickTopHighlight = isDarkMode ? '#2A344B' : '#FFFFFF';
  const brickBottomShade = isDarkMode ? '#101520' : '#DFDCD2';

  const FLOODLIGHT_X = [390, 720, 1050];

  // Static scenery: memoized so live snapshots (every ~2.5s) skip re-diffing ~600 SVG nodes.
  const sceneryBackdropSvg = useMemo(() => (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-10"
          viewBox="0 0 1440 760"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={isDarkMode ? '#080C14' : '#8ED2F2'} />
              <stop offset="60%" stopColor={isDarkMode ? '#121A2B' : '#BFE8FA'} />
              <stop offset="100%" stopColor={isDarkMode ? '#1A2438' : '#E3F6FF'} />
            </linearGradient>
          </defs>

          {/* Sky Backdrop */}
          <rect x="0" y="0" width="1440" height="760" fill="url(#skyGrad)" />

          {isDarkMode && (
            <g fill="#FFF9D2" opacity="0.85">
              <circle cx="18" cy="36" r="1.5" />
              <circle cx="38" cy="78" r="2" />
              <circle cx="14" cy="128" r="1.2" />
              <circle cx="1404" cy="30" r="1.8" />
              <circle cx="1426" cy="64" r="1.4" />
              <circle cx="1412" cy="112" r="2" />
              <path
                d="M 1422,18 A 9,9 0 1,0 1430,32 A 7,7 0 1,1 1422,18 Z"
                fill="#FFE985"
              />
            </g>
          )}

          {/* LEFT ALLEY DISTANT BUILDINGS & SWAYING STREET TREE */}
          <g stroke="#1B1F24" strokeWidth="2.2" strokeLinejoin="round">
            <rect
              x="6"
              y="105"
              width="48"
              height="290"
              fill={isDarkMode ? '#1E293B' : '#9CC0D6'}
            />
            <rect
              x="14"
              y="90"
              width="32"
              height="15"
              fill={isDarkMode ? '#172030' : '#85ACC4'}
            />
            {[125, 155, 185, 215, 245].map((wy) => (
              <g key={`lw-${wy}`}>
                <rect
                  x="13"
                  y={wy}
                  width="10"
                  height="16"
                  fill={
                    isDarkMode
                      ? wy % 2 === 0
                        ? '#FFE484'
                        : '#0F172A'
                      : '#BEE3F8'
                  }
                />
                <rect
                  x="31"
                  y={wy}
                  width="10"
                  height="16"
                  fill={
                    isDarkMode
                      ? wy % 3 === 0
                        ? '#FFE484'
                        : '#0F172A'
                      : '#BEE3F8'
                  }
                />
              </g>
            ))}

            <polygon
              points="0,235 54,265 54,590 0,590"
              fill={isDarkMode ? '#2B2428' : '#E6C29F'}
            />
            <polygon
              points="0,330 48,350 48,590 0,590"
              fill={isDarkMode ? '#382328' : '#E08E79'}
            />
            <polygon
              points="6,268 24,278 24,308 6,298"
              fill={isDarkMode ? '#FFE484' : '#6B7280'}
            />
            <polygon
              points="30,282 46,290 46,318 30,310"
              fill={isDarkMode ? '#1E293B' : '#6B7280'}
            />
            <polygon
              points="8,365 26,374 26,404 8,395"
              fill={isDarkMode ? '#FFE484' : '#4A5568'}
            />

            <g className="animate-tree-breeze">
              <path
                d="M 18,520 L 14,650 L 32,650 L 28,520 Z"
                fill={isDarkMode ? '#3B2820' : '#7C4D34'}
              />
              <path
                d="M -12,535 C -18,495 8,470 28,482 C 36,455 62,468 58,502 C 68,522 56,556 34,558 C 14,566 -8,558 -12,535 Z"
                fill={isDarkMode ? '#1E4628' : '#4D9440'}
              />
              <path
                d="M -8,495 C -6,455 24,440 42,462 C 58,472 56,512 32,518 C 10,522 -6,514 -8,495 Z"
                fill={isDarkMode ? '#295D35' : '#68B456'}
              />
              <path
                d="M 2,468 C 12,452 32,456 38,472"
                fill="none"
                stroke={isDarkMode ? '#3D7A49' : '#8CE076'}
                strokeWidth="2.5"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* RIGHT ALLEY DISTANT BUILDINGS & LUSH SWAYING STREET TREE */}
          <g stroke="#1B1F24" strokeWidth="2.2" strokeLinejoin="round">
            <rect
              x="1386"
              y="84"
              width="48"
              height="320"
              fill={isDarkMode ? '#1B2536' : '#A9C6D9'}
            />
            <rect
              x="1398"
              y="112"
              width="10"
              height="18"
              fill={isDarkMode ? '#FFE484' : '#64748B'}
            />
            <rect
              x="1416"
              y="148"
              width="10"
              height="18"
              fill={isDarkMode ? '#0F172A' : '#64748B'}
            />
            <rect
              x="1398"
              y="186"
              width="10"
              height="18"
              fill={isDarkMode ? '#FFE484' : '#64748B'}
            />

            <g className="animate-tree-breeze">
              <path
                d="M 1408,450 L 1400,660 L 1428,660 L 1422,450 Z"
                fill={isDarkMode ? '#3B2820' : '#7A4930'}
              />
              <path
                d="M 1412,485 L 1388,448 M 1418,465 L 1436,435"
                fill="none"
                stroke={isDarkMode ? '#3B2820' : '#7A4930'}
                strokeWidth="7"
                strokeLinecap="round"
              />
              <path
                d="M 1380,455 C 1368,425 1384,385 1412,390 C 1420,362 1452,368 1452,405 C 1462,435 1446,478 1416,478 C 1396,482 1384,472 1380,455 Z"
                fill={isDarkMode ? '#1E4628' : '#4E9541'}
              />
              <path
                d="M 1382,380 C 1372,338 1402,302 1432,316 C 1456,326 1460,378 1432,396 C 1408,408 1388,402 1382,380 Z"
                fill={isDarkMode ? '#2A5E36' : '#67B355'}
              />
              <path
                d="M 1384,295 C 1382,256 1414,234 1442,252 C 1460,268 1456,314 1428,324 C 1404,330 1386,318 1384,295 Z"
                fill={isDarkMode ? '#347042' : '#79C666'}
              />
              <path
                d="M 1396,278 C 1406,265 1426,268 1432,284 M 1394,352 C 1408,340 1428,346 1432,362"
                fill="none"
                stroke={isDarkMode ? '#4B8E58' : '#9AE687'}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </g>
          </g>

          {/* BASE BRICK WALL COURSES (x=54..1386) */}
          <g>
            <rect
              x="54"
              y="0"
              width="1332"
              height="760"
              fill={isDarkMode ? '#181F2E' : '#F5F4EE'}
              stroke="#1B1F24"
              strokeWidth="3.2"
            />

            {brickCourses.map((course) => (
              <g key={`course-${course.rowIdx}`}>
                {course.bricks.map((b, bIdx) => {
                  const fill = activeBrickPalette[b.toneIdx];
                  return (
                    <g key={`brick-${course.rowIdx}-${bIdx}`}>
                      <rect
                        x={b.x}
                        y={course.y}
                        width={b.w}
                        height={course.h}
                        fill={fill}
                      />
                      <line
                        x1={b.x + 2}
                        y1={course.y + 2}
                        x2={b.x + b.w - 2}
                        y2={course.y + 2}
                        stroke={brickTopHighlight}
                        strokeWidth="1.5"
                        opacity={isDarkMode ? 0.35 : 0.85}
                      />
                      <line
                        x1={b.x + 2}
                        y1={course.y + course.h - 2}
                        x2={b.x + b.w - 2}
                        y2={course.y + course.h - 2}
                        stroke={brickBottomShade}
                        strokeWidth="1.5"
                        opacity="0.7"
                      />
                      {bIdx > 0 && (
                        <line
                          x1={b.x}
                          y1={course.y}
                          x2={b.x + b.seamJitter}
                          y2={course.y + course.h}
                          stroke={mortarColor}
                          strokeWidth="2.4"
                          strokeLinecap="round"
                        />
                      )}
                      {b.hasHatch && b.w > 70 && (
                        <path
                          d={`M ${b.x + 18},${course.y + 11} L ${b.x + 46},${course.y + 11} M ${
                            b.x + 30
                          },${course.y + 21} L ${b.x + 68},${course.y + 21}`}
                          stroke={mortarColor}
                          strokeWidth="1.3"
                          strokeLinecap="round"
                          opacity="0.65"
                        />
                      )}
                      {b.hasCrumb && b.w > 65 && (
                        <path
                          d={`M ${b.x + b.w - 24},${course.y + 8} L ${b.x + b.w - 12},${
                            course.y + 15
                          }`}
                          stroke={mortarColor}
                          strokeWidth="1.4"
                          strokeLinecap="round"
                          opacity="0.55"
                        />
                      )}
                    </g>
                  );
                })}
                <line
                  x1="54"
                  y1={course.y}
                  x2="1386"
                  y2={course.y}
                  stroke={mortarColor}
                  strokeWidth="2.5"
                />
              </g>
            ))}
          </g>

          {/* FADED PASTEL GRAFFITI DOODLES ON LOWER BRICKS */}
          <g opacity={isDarkMode ? '0.32' : '0.46'}>
            <path
              d="M 150,490 C 142,476 124,482 132,498 L 150,516 L 168,498 C 176,482 158,476 150,490 Z"
              fill="#FF9EBB"
              stroke="#D9537F"
              strokeWidth="2.5"
            />
            <polygon
              points="220,468 226,482 242,484 230,494 234,510 220,502 206,510 210,494 198,484 214,482"
              fill="#B8C0FF"
              stroke="#5A67D8"
              strokeWidth="2"
            />
            <polygon
              points="760,575 765,586 778,588 768,596 771,609 760,602 749,609 752,596 742,588 755,586"
              fill="#9BF6FF"
              stroke="#319795"
              strokeWidth="2"
            />
            <path
              d="M 1180,450 C 1172,436 1154,442 1162,458 L 1180,476 L 1198,458 C 1206,442 1188,436 1180,450 Z"
              fill="#C8A2EB"
              stroke="#6B46C1"
              strokeWidth="2.5"
            />
            <path
              d="M 1140,515 Q 1190,485 1245,510 T 1330,495"
              fill="none"
              stroke="#FFE066"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 1160,545 Q 1215,520 1270,545"
              fill="none"
              stroke="#FF9EBB"
              strokeWidth="10"
              strokeLinecap="round"
            />
          </g>
        </svg>
  ), [brickCourses, isDarkMode]);
  const sceneryOverlaySvg = useMemo(() => (
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none z-26"
          viewBox="0 0 1440 760"
          preserveAspectRatio="none"
        >
          <defs>
            <linearGradient id="floodConeGrad" x1="0" y1="0" x2="0" y2="1">
              <stop
                offset="0%"
                stopColor="#FFE985"
                stopOpacity={isDarkMode ? '0.62' : '0.32'}
              />
              <stop
                offset="45%"
                stopColor="#FFD452"
                stopOpacity={isDarkMode ? '0.28' : '0.14'}
              />
              <stop offset="100%" stopColor="#FFB800" stopOpacity="0" />
            </linearGradient>

            <linearGradient id="streetLampConeGrad" x1="0.7" y1="0" x2="0.2" y2="1">
              <stop
                offset="0%"
                stopColor="#FFF099"
                stopOpacity={isDarkMode ? '0.68' : '0.35'}
              />
              <stop
                offset="50%"
                stopColor="#FFD24C"
                stopOpacity={isDarkMode ? '0.30' : '0.14'}
              />
              <stop offset="100%" stopColor="#FFA800" stopOpacity="0" />
            </linearGradient>

            <radialGradient id="wallLightPool" cx="50%" cy="42%" r="52%">
              <stop
                offset="0%"
                stopColor="#FFF2A6"
                stopOpacity={isDarkMode ? '0.38' : '0.18'}
              />
              <stop
                offset="55%"
                stopColor="#FFD147"
                stopOpacity={isDarkMode ? '0.16' : '0.07'}
              />
              <stop offset="100%" stopColor="#FFB800" stopOpacity="0" />
            </radialGradient>

            <radialGradient id="bulbHalo" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFBE0" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#FFD84D" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#FFAE00" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* SYNCHRONIZED 1:1 BRICK MORTAR GROOVES OVER THE GRAFFITI PAINT */}
          <g opacity={isDarkMode ? '0.38' : '0.34'}>
            {!wallPhotoUrl && brickCourses.map((course) => (
              <g key={`mortar-over-${course.rowIdx}`}>
                <line
                  x1="54"
                  y1={course.y}
                  x2="1386"
                  y2={course.y}
                  stroke="#1B1F24"
                  strokeWidth="2.2"
                />
                <line
                  x1="54"
                  y1={course.y + 2}
                  x2="1386"
                  y2={course.y + 2}
                  stroke="#FFFFFF"
                  strokeWidth="1.1"
                  opacity="0.55"
                />
                {course.bricks.map((b, bIdx) =>
                  bIdx > 0 ? (
                    <line
                      key={`v-over-${course.rowIdx}-${bIdx}`}
                      x1={b.x}
                      y1={course.y}
                      x2={b.x + b.seamJitter}
                      y2={course.y + course.h}
                      stroke="#1B1F24"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                  ) : null
                )}
              </g>
            ))}
          </g>

          {/* Top Architectural Stone Coping Ledge Cap */}
          <g>
            <rect
              x="48"
              y="0"
              width="1344"
              height="14"
              rx="2"
              fill={isDarkMode ? '#263044' : '#E5E2D7'}
              stroke="#1B1F24"
              strokeWidth="2.8"
            />
            {[220, 410, 600, 790, 980, 1170].map((sx) => (
              <line
                key={`coping-${sx}`}
                x1={sx}
                y1="0"
                x2={sx}
                y2="14"
                stroke="#1B1F24"
                strokeWidth="2"
              />
            ))}
            <rect
              x="55"
              y="14"
              width="1330"
              height="7"
              fill="#000000"
              opacity={isDarkMode ? '0.45' : '0.12'}
            />
            <line x1="54" y1="0" x2="54" y2="760" stroke="#1B1F24" strokeWidth="3.2" />
            <line x1="1386" y1="0" x2="1386" y2="760" stroke="#1B1F24" strokeWidth="3.2" />
          </g>

          {/* Left Metal Drainpipe */}
          <g>
            <rect
              x="76"
              y="14"
              width="7"
              height="746"
              fill="#000000"
              opacity={isDarkMode ? '0.45' : '0.14'}
            />
            <rect
              x="60"
              y="0"
              width="16"
              height="760"
              fill={isDarkMode ? '#4A5568' : '#CBD2D9'}
              stroke="#1B1F24"
              strokeWidth="2.6"
            />
            <line
              x1="65"
              y1="0"
              x2="65"
              y2="760"
              stroke={isDarkMode ? '#718096' : '#F1F5F9'}
              strokeWidth="2.5"
            />
            {[112, 308, 504, 680].map((cy) => (
              <g key={`collar-${cy}`}>
                <rect
                  x="56"
                  y={cy}
                  width="24"
                  height="10"
                  rx="2"
                  fill={isDarkMode ? '#2D3748' : '#94A3B8'}
                  stroke="#1B1F24"
                  strokeWidth="2.2"
                />
                <circle cx="59" cy={cy + 5} r="1.5" fill="#1B1F24" />
                <circle cx="77" cy={cy + 5} r="1.5" fill="#1B1F24" />
              </g>
            ))}
          </g>

          {/* Hanging Botanical Ivy Vines Swaying in the Breeze */}
          <g className="animate-vine-secondary">
            {LEFT_CANOPY_LEAVES.map((leaf, i) => (
              <BotanicalIvyLeaf
                key={`canopy-${i}`}
                leaf={leaf}
                isDarkMode={isDarkMode}
                lightsOn={lightsOn}
              />
            ))}
          </g>

          <g className="animate-vine-primary">
            <path
              d="M 152,6 Q 140,88 128,168 Q 112,244 102,322"
              fill="none"
              stroke="#000000"
              strokeWidth="4"
              opacity={isDarkMode ? '0.4' : '0.15'}
              transform="translate(4, 5)"
            />
            <path
              d="M 152,6 Q 140,88 128,168 Q 112,244 102,322"
              fill="none"
              stroke={isDarkMode ? '#1E3F20' : '#2E5E24'}
              strokeWidth="3.6"
              strokeLinecap="round"
            />
            <path
              d="M 134,132 Q 112,138 110,150 M 118,218 Q 96,226 98,238 M 102,322 Q 94,338 104,344"
              fill="none"
              stroke={isDarkMode ? '#2A592C' : '#3F7D32'}
              strokeWidth="2"
              strokeLinecap="round"
            />
            {LEFT_VINE_A_LEAVES.map((leaf, i) => (
              <BotanicalIvyLeaf
                key={`vineA-${i}`}
                leaf={leaf}
                isDarkMode={isDarkMode}
                lightsOn={lightsOn}
              />
            ))}
          </g>

          <g className="animate-vine-secondary">
            <path
              d="M 186,10 Q 194,85 178,158 Q 168,214 172,262"
              fill="none"
              stroke={isDarkMode ? '#1E3F20' : '#2E5E24'}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M 172,262 Q 164,278 174,284"
              fill="none"
              stroke={isDarkMode ? '#2A592C' : '#3F7D32'}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {LEFT_VINE_B_LEAVES.map((leaf, i) => (
              <BotanicalIvyLeaf
                key={`vineB-${i}`}
                leaf={leaf}
                isDarkMode={isDarkMode}
                lightsOn={lightsOn}
              />
            ))}
          </g>

          <g className="animate-vine-primary">
            <path
              d="M 224,8 Q 234,68 222,132 Q 216,168 224,202"
              fill="none"
              stroke={isDarkMode ? '#1E3F20' : '#2E5E24'}
              strokeWidth="2.8"
              strokeLinecap="round"
            />
            {LEFT_VINE_C_LEAVES.map((leaf, i) => (
              <BotanicalIvyLeaf
                key={`vineC-${i}`}
                leaf={leaf}
                isDarkMode={isDarkMode}
                lightsOn={lightsOn}
              />
            ))}
          </g>

          <g className="animate-vine-secondary">
            <path
              d="M 918,4 Q 904,68 920,132 Q 912,175 910,214"
              fill="none"
              stroke="#000000"
              strokeWidth="3.5"
              opacity={isDarkMode ? '0.4' : '0.14'}
              transform="translate(4, 4)"
            />
            <path
              d="M 918,4 Q 904,68 920,132 Q 912,175 910,214"
              fill="none"
              stroke={isDarkMode ? '#1E3F20' : '#2E5E24'}
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <path
              d="M 910,214 Q 902,228 912,235"
              fill="none"
              stroke={isDarkMode ? '#2A592C' : '#3F7D32'}
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            {RIGHT_VINE_LEAVES.map((leaf, i) => (
              <BotanicalIvyLeaf
                key={`vineR-${i}`}
                leaf={leaf}
                isDarkMode={isDarkMode}
                lightsOn={lightsOn}
              />
            ))}
          </g>

        </svg>
  ), [brickCourses, isDarkMode, lightsOn, wallPhotoUrl]);

  return (
    <div
      className={`relative w-full h-screen min-h-[680px] flex flex-col justify-between overflow-hidden select-none transition-colors duration-500 ${
        isDarkMode ? 'bg-[#0D1118]' : 'bg-[#2F3338]'
      }`}
    >
      {/* UPPER 85%: THE 2.5D HAND-CRAFTED CARTOON BRICK WALL + SYNCHRONIZED MORTAR OVERLAY + SIDEWALK */}
      <div
        ref={stageRef}
        className="relative flex-1 w-full flex flex-col justify-between overflow-hidden"
      >
        {/* =====================================================================
            LAYER 1 (z-10): BASE BRICK WALL & LEFT/RIGHT CITY ALLEY ENVIRONMENT
           ===================================================================== */}
        {sceneryBackdropSvg}

        {/* Wall photo: sits on the brick rect (x 54..1386 of 1440). Cover-fit, so the none-scaled SVG never stretches it. */}
        {wallPhotoUrl && (
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-[3.75%] w-[92.5%] z-10 bg-cover bg-center pointer-events-none"
            style={{ backgroundImage: `url("${wallPhotoUrl}")` }}
          />
        )}

        {/* =====================================================================
            LAYER 3 (z-26): SYNCHRONIZED WORLD-SPACE BRICK MORTAR OVERLAY + VINES + LIGHTS
            Uses the EXACT SAME viewBox="0 0 1440 760" and brickCourses array so
            every horizontal & vertical brick mortar line passes 100% seamlessly
            across the graffiti ads with zero seam mismatch!
           ===================================================================== */}
        {sceneryOverlaySvg}

        {/* DIEGETIC SCENE HEADER: Street Signpost (Left), Top Floating Status Pill (Center), Replay Swarm (Right) */}
        {!isEmbedMode && (
          <header className="relative z-50 px-3 sm:px-8 pt-2 pb-1 flex flex-wrap items-center justify-between gap-2.5">
            {/* LEFT DRAINPIPE SIGNPOST ASSEMBLY + TOUR BUTTON */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center">
                <div className="hidden sm:block w-3 h-5 bg-[#64748B] border-2 border-[#1B1F24] -mr-1 rounded-l-xs shadow-[2px_2px_0px_#1B1F24]" />
                <div className="relative bg-[#1B4332] text-[#F8F9FA] border-[3px] border-[#1B1F24] rounded-xs px-2.5 py-1 shadow-[4px_4px_0px_rgba(20,20,20,0.85)] flex items-center gap-2">
                  <div className="absolute inset-0.5 border border-[#D8F3DC]/35 pointer-events-none" />

                  <div className="flex flex-col leading-none">
                    <span className="text-[8px] font-ui font-bold tracking-widest text-[#95D5B2] uppercase">
                      GLOBAL BILLBOARD
                    </span>
                    <span className="font-btn font-extrabold text-sm sm:text-base tracking-tight text-white">
                      HOT SEAT ST.
                    </span>
                  </div>

                  <div
                    className="hidden xl:inline-flex items-center gap-1 px-2 py-0.5 bg-[#0F291E] border border-[#95D5B2]/40 rounded-xs font-ui text-[10px] font-bold text-[#D8F3DC]"
                    title="Exact 10:1 Ratio: Every 10 site views spawns 1 tiny person on the sidewalk below!"
                  >
                    <Users className="w-3 h-3 text-[#FFE66D]" />
                    <span className="font-mono tabular-nums text-white">{totalViews}</span>
                    <span className="text-white/40">=</span>
                    <span className="font-mono tabular-nums text-[#FFE66D]">{tinyPeopleCount}</span>
                  </div>

                  {userAccount && (
                    <div
                      className="hidden md:flex px-1.5 py-0.5 bg-[#1B4332] border border-[#95D5B2]/40 rounded-xs items-center gap-1"
                      title={`Signed in as ${userAccount.name} (${userAccount.email})`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                      <span className="text-[10px] font-ui font-bold text-[#D8F3DC]">
                        {userAccount.name}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {onStartOnboarding && (
                <button
                  type="button"
                  onClick={onStartOnboarding}
                  className={`street-ui-btn px-2.5 py-1 rounded-xs text-[11px] font-extrabold uppercase flex items-center gap-1.5 cursor-pointer ${
                    onboardingStep > 0
                      ? 'bg-[#FF4733] text-white'
                      : 'bg-[#FFE66D] text-[#111318] hover:bg-[#fff099]'
                  }`}
                  title={onboardingStep > 0 ? 'Restart the launch tour' : 'Show me how to launch a web app'}
                >
                  <Sparkles className="w-3 h-3" />
                  <span className="tabular-nums">
                    {onboardingStep > 0
                      ? `Tour ${Math.min(onboardingStep, TOUR_TOTAL)}/${TOUR_TOTAL}`
                      : 'Tour'}
                  </span>
                </button>
              )}
            </div>

            {/* TOP-RIGHT SPACER */}
            <div className="hidden sm:flex items-center gap-1.5" />
          </header>
        )}

        {/* =====================================================================
            LAYER 2 (z-10..30): REMNANTS & MODULAR WALL AD BOUNDED ON BRICK WALL
            overflow-visible so hauled ad pieces can fly smoothly off-screen!
           ===================================================================== */}
        <div className="relative flex-1 w-[93%] mx-auto flex items-center justify-center my-0 overflow-visible">
          {/* FADED WHITED-OUT REMNANTS ARRAY */}
          {fadedRemnants.map(({ layer, remnantAge, decreasingOpacity, scale, whitewashBlendMode }, idx) => {
            const slot = WALL_REMNANT_SLOTS[idx % WALL_REMNANT_SLOTS.length];

            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => setInspectedLayer(layer)}
                title={`Defeated Remnant #${layer.layerIndex} (${layer.companyName}) · Stolen by ${
                  layer.displacedByCompany || 'Challenger'
                } — Click to inspect`}
                style={{
                  transform: `translate(${slot.x}%, ${slot.y}%) rotate(${slot.rot}deg) scale(${scale})`,
                  opacity: decreasingOpacity,
                  mixBlendMode: whitewashBlendMode,
                  zIndex: idx + 10,
                }}
                className="absolute w-[80%] max-w-[960px] cursor-pointer transition-all duration-200 hover:!opacity-95 hover:!mix-blend-normal hover:scale-[0.86] hover:z-25"
              >
                <CartoonAdArtwork
                  templateId={layer.templateId || 'BOMB_BURST'}
                  headline={layer.headline}
                  url={layer.url}
                  logoDataUrl={layer.logoDataUrl}
                  sprayColor={layer.sprayColor}
                  textColor={layer.textColor}
                  accentColor={layer.accentColor}
                  companyName={layer.companyName}
                  isRemnant={true}
                  remnantAge={remnantAge}
                  isDarkMode={isDarkMode}
                />
              </button>
            );
          })}

          {/* ACTIVE MODULAR STARTUP BILLBOARD OVER THE BARE BRICKS */}
          {!billboard.isKillSwitchActive ? (
            <div
              ref={adBoundsRef}
              className="relative w-full h-full overflow-visible"
            >
              <ModularWallAd
                ad={displayedAd}
                registerNodeRef={registerNodeRef}
                interactive={swarmPhase === 'idle'}
              />
              {/* Incoming ad sits in the same box, hidden until the swarm places each block */}
              <div
                ref={incomingBoundsRef}
                className="absolute inset-0 pointer-events-none"
                style={{ visibility: 'hidden' }}
              >
                <ModularWallAd
                  ad={topLayerAd}
                  registerNodeRef={registerIncomingNodeRef}
                  interactive={false}
                />
              </div>
            </div>
          ) : (
            <div className="relative z-25 wall-white-brick-btn rounded-xl px-10 py-10 max-w-xl text-center">
              <p className="font-btn font-extrabold uppercase text-3xl sm:text-4xl tracking-tight text-[#D96B52]">
                AD BUFFED OFF THE BRICKS!
              </p>
              <p className="mt-2 font-ui text-sm font-semibold opacity-85">
                Pick a bot on the curb below to claim 5 minutes for{' '}
                <span className="font-mono font-bold">
                  ${(billboard.nextTakeoverBlockCostCents / 100).toFixed(2)}
                </span>
              </p>
            </div>
          )}
        </div>

        {/* 60FPS AUTONOMOUS AGENT SWARM OVERLAY (TETHER TRAILS, CURSORS, SPEECH BUBBLE) */}
        <SwarmStageOverlay
          stageRef={stageRef}
          adBoundsRef={adBoundsRef}
          incomingBoundsRef={incomingBoundsRef}
          nodeElementsRef={nodeElementsRef}
          incomingNodeElementsRef={incomingNodeElementsRef}
          agents={agents}
          billboard={billboard}
          wallLayers={wallLayers}
          displayedAd={displayedAd}
          onDisplayedAdChange={setDisplayedAd}
          onPhaseChange={handlePhaseChange}
          deferInitialTakeover={!isEmbedMode && onboardingStep === 1}
        />

        {/* Inspected Remnant Speech Bubble */}
        {inspectedLayer && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-40 max-w-xl w-[92%]">
            <div className="wall-white-brick-btn rounded-xl px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-btn font-extrabold uppercase text-[#D96B52]">
                  DEFEATED REMNANT #{inspectedLayer.layerIndex} · {inspectedLayer.companyName}
                </div>
                <div className="text-sm font-ui font-bold">
                  “{inspectedLayer.headline}” ·{' '}
                  <span className="font-mono underline">{inspectedLayer.url}</span>
                </div>
                <div className="text-xs font-ui opacity-80">
                  {inspectedLayer.displacedByCompany ? (
                    <>
                      Sniped &amp; painted over by <strong>{inspectedLayer.displacedByCompany}</strong> · Instant
                      PayPal pro-rata refund:{' '}
                      <strong className="font-mono text-[#10B981]">
                        +${(inspectedLayer.refundedCents / 100).toFixed(2)}
                      </strong>
                    </>
                  ) : (
                    <span>Currently holding top spot on the wall</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectedLayer(null)}
                className="street-ui-btn px-3 py-1 text-xs font-btn font-extrabold uppercase bg-[#FFE66D] text-[#111318] rounded-xs cursor-pointer self-start sm:self-center whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* =================================================================
            ONBOARDING HAPPY-PATH TOUR OVERLAY CARDS ON THE WALL STAGE
            Step 1: Tells the new user where to tap first (Vendor Booth or + Launch Web App)
            Step 5: Celebrates their live Web App on the billboard & explains what's next
           ================================================================= */}
        {!isEmbedMode && onboardingStep === 1 && (
          <div
            role="dialog"
            aria-labelledby="tour-step-1-title"
            className="absolute bottom-24 right-3 sm:right-44 z-50 w-[min(360px,calc(100%-1.5rem))] pointer-events-auto"
          >
            <div className="bg-[#111318] text-white border-2 border-[#FFE66D] shadow-[0_12px_32px_rgba(0,0,0,0.45)] rounded-xl p-4 space-y-3">
              <TourProgress step={1} onSkip={() => onAdvanceOnboarding?.(0)} />

              <div className="space-y-1">
                <h3 id="tour-step-1-title" className="font-btn text-base font-extrabold text-white text-balance">
                  Put your web app on the #1 spot
                </h3>
                <p className="text-[13px] text-slate-300 leading-relaxed">
                  Name it, write a headline, fund a bot. About a minute. Start at the{' '}
                  <strong className="text-white">vendor booth</strong> or{' '}
                  <strong className="text-white">Launch Web App</strong> on the curb.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-0.5">
                <button
                  type="button"
                  onClick={() => onAdvanceOnboarding?.(0)}
                  className="text-xs text-slate-400 hover:text-white underline-offset-4 hover:underline cursor-pointer"
                >
                  I&apos;ll explore first
                </button>
                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    onNavigateBrick('studio');
                    onAdvanceOnboarding?.(2);
                  }}
                  className="street-ui-btn px-3.5 py-1.5 rounded-lg bg-[#FF4733] hover:bg-[#ff5947] text-white font-btn font-extrabold text-xs uppercase cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFE66D]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Open studio</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {!isEmbedMode && onboardingStep === TOUR_DONE_STEP && (
          <div
            role="dialog"
            aria-labelledby="tour-done-title"
            className="absolute bottom-24 left-1/2 -translate-x-1/2 z-50 w-[min(400px,calc(100%-1.5rem))] pointer-events-auto"
          >
            <div className="bg-[#111318] text-white border-2 border-[#7CFF00] shadow-[0_12px_32px_rgba(0,0,0,0.45)] rounded-xl p-4 space-y-3">
              <TourProgress step={TOUR_DONE_STEP} onSkip={() => onAdvanceOnboarding?.(0)} skipLabel="Close" />

              <div className="space-y-1">
                <h3 id="tour-done-title" className="font-btn text-base font-extrabold text-white text-balance">
                  <span className="text-[#FFE66D]">{topLayer?.companyName || 'Your web app'}</span> is on the wall
                </h3>
                <p className="text-[13px] text-slate-300 leading-relaxed">
                  Your bot now defends the spot on its own and refunds unused time if it gets sniped.
                </p>
              </div>

              <ul className="text-[13px] text-slate-300 space-y-1.5">
                <li className="flex gap-2">
                  <Crosshair className="w-4 h-4 mt-0.5 shrink-0 text-[#7CFF00]" />
                  <span>Visitors click the mural to open your URL.</span>
                </li>
                <li className="flex gap-2">
                  <SprayCan className="w-4 h-4 mt-0.5 shrink-0 text-[#7CFF00]" />
                  <span>Restyle anytime from the curb: pick a style or upload a logo.</span>
                </li>
              </ul>

              <div className="flex justify-end pt-0.5">
                <button
                  type="button"
                  autoFocus
                  onClick={() => onAdvanceOnboarding?.(0)}
                  className="street-ui-btn px-4 py-1.5 rounded-lg bg-[#7CFF00] hover:bg-[#8fff26] text-[#111318] font-btn font-extrabold text-xs uppercase cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 2.5D CONCRETE SIDEWALK + 10:1 TINY CROWD + VENDOR BOOTH */}
        <TinySidewalkCrowd
          totalViews={totalViews}
          activeViewers={billboard.activeViewersCount || 1}
          isDarkMode={isDarkMode}
          lightsOn={lightsOn}
          agentCount={agents.length}
          recentSnipeAttacker={swarmPhase !== 'idle' ? swarmWinnerName : null}
          highlightVendorForTour={onboardingStep === 1}
          onOpenVendorModal={
            !isEmbedMode
              ? () => {
                  onNavigateBrick('studio');
                  if (onboardingStep === 1) {
                    onAdvanceOnboarding?.(2);
                  }
                }
              : undefined
          }
          onAddViews={
            !isEmbedMode && onAddCrowd
              ? (cnt) => handleAction('crowd', () => onAddCrowd(cnt))
              : undefined
          }
        />
      </div>

      {/* =====================================================================
          BOTTOM ASPHALT STREET CURB BAR:
          Row 1: Active Swarm Bot Switcher + Rival Blitz & New Agent
          Row 2: Direct Snipe, X-Ray Peel & Sound Toggle
         ===================================================================== */}
      {!isEmbedMode && (
        <footer className="relative z-50 w-full bg-[#14171D] border-t-[3px] border-[#0E1014] px-3 sm:px-5 py-2 text-[#F4F5F8]">
          <div className="max-w-[1440px] mx-auto flex flex-col gap-2">
            {/* ROW 1: COMPACT BOT AGENT SWITCHER + RIVAL BLITZ */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-btn font-extrabold uppercase text-[#94A3B8] inline-flex items-center gap-1.5">
                  <Swords className="w-3.5 h-3.5 text-[#FF4733]" />
                  <span>Active Bot Swarm:</span>
                </span>

                <div className="flex items-center bg-[#0E1117] border-2 border-[#090B0E] rounded-xs p-0.5 gap-1 flex-wrap">
                  {eligibleManualAgents.map((agent, idx) => {
                    const isHolder = billboard.currentHolderAgentId === agent.id;
                    const isSelected = activeSelectedAgent?.id === agent.id;
                    const neon = assignBotNeonColor(agent, idx);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => {
                          onSelectManualAgentId(agent.id);
                          const nextTemplate = agent.templateId || selectedTemplateId;
                          if (agent.templateId) setSelectedTemplateId(agent.templateId);
                          const nextLogo =
                            agent.logoDataUrl !== undefined ? agent.logoDataUrl : customLogoDataUrl;
                          if (agent.logoDataUrl !== undefined)
                            setCustomLogoDataUrl(agent.logoDataUrl);
                          void handleAction('takeover', () =>
                            onManualTakeover(agent.id, nextTemplate, nextLogo || undefined)
                          );
                        }}
                        title={`Launch ${agent.companyName} swarm takeover (${agent.compiledStrategy.personality.toUpperCase()}) · Balance: $${(
                          agent.balanceCents / 100
                        ).toFixed(2)}`}
                        className={`px-2.5 py-0.5 rounded-xs font-hud font-bold text-xs uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-60 ${
                          isSelected
                            ? 'bg-[#FFE66D] text-[#0E1117]'
                            : isHolder
                            ? 'bg-[#1E293B] text-[#7CFF00] border border-[#7CFF00]/40'
                            : 'text-[#CBD5E1] hover:bg-[#1E2430]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/60"
                          style={{ backgroundColor: neon }}
                        />
                        <span>{agent.companyName}</span>
                        {isHolder && <Crown className="w-3 h-3 text-[#FFE66D] fill-current" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-auto">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleAction('blitz', handleRivalBlitzWave)}
                  title="Trigger a multi-bot Rival Swarm Blitz so competing agents tear down and rebuild #1 back-to-back!"
                  className={`street-ui-btn px-2.5 py-1 rounded-xs font-btn font-bold text-xs uppercase inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                    onboardingStep === 1
                      ? 'bg-[#262B33] hover:bg-[#323944] text-[#94A3B8]'
                      : 'bg-[#FFE66D] hover:bg-[#fff099] text-[#111318]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5 text-[#FF4733] fill-current" />
                  <span>Rival Swarm Blitz</span>
                </button>

                <button
                  type="button"
                  onClick={() => onNavigateBrick('publishers')}
                  className="street-ui-btn px-2.5 py-1 rounded-xs font-btn font-bold text-xs uppercase inline-flex items-center gap-1.5 cursor-pointer bg-[#17324A] hover:bg-[#21425F] text-[#B9E7FF]"
                >
                  <span>Game Ads</span>
                </button>
              </div>
            </div>

            {/* ROW 2: AD TEMPLATE SELECTOR, LOGO UPLOAD, DIRECT SPRAY OVER & DEMO CONTROLS */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/10">
              {/* Right: Spray Over with Selected Agent + X-Ray Peel + Judge Tools */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() =>
                    handleAction('takeover', () =>
                      onManualTakeover(
                        activeSelectedAgent?.id || '',
                        selectedTemplateId,
                        customLogoDataUrl || undefined
                      )
                    )
                  }
                  className="street-ui-btn px-3.5 py-1 text-xs font-btn font-extrabold uppercase bg-[#FF4733] hover:bg-[#ff5947] text-white rounded-xs inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  <Zap className="w-3.5 h-3.5 fill-current" />
                  <span>
                    {activeSelectedAgent
                      ? `${activeSelectedAgent.companyName} Snipe`
                      : 'Claim Wall'}{' '}
                    <span className="font-mono">
                      (${(billboard.nextTakeoverBlockCostCents / 100).toFixed(2)})
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleSound}
                  className="street-ui-btn px-2.5 py-1 bg-[#262B33] hover:bg-[#323944] rounded-xs font-btn font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  {soundEnabled ? (
                    <>
                      <Volume2 className="w-3 h-3 text-[#7CFF00]" />
                      <span>Audio On</span>
                    </>
                  ) : (
                    <>
                      <VolumeX className="w-3 h-3 text-[#94A3B8]" />
                      <span>Muted</span>
                    </>
                  )}
                </button>
                <label
                  title="Use your own photo as the wall background"
                  className="street-ui-btn px-2.5 py-1 bg-[#262B33] hover:bg-[#323944] rounded-xs font-btn font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
                >
                  <ImagePlus className="w-3 h-3" />
                  <span>{wallPhotoUrl ? 'Swap Photo' : 'Wall Photo'}</span>
                  <input type="file" accept="image/*" onChange={handleWallPhotoUpload} className="hidden" />
                </label>
                {wallPhotoUrl && (
                  <button
                    type="button"
                    onClick={() => setWallPhotoUrl('')}
                    title="Remove the wall photo"
                    className="street-ui-btn px-2.5 py-1 bg-[#262B33] hover:bg-[#323944] rounded-xs font-btn font-bold text-xs cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>

            {/* Thin Lease Countdown Progress Bar */}
            <div className="w-full h-1 bg-[#0E1014] rounded-full overflow-hidden">
              <div
                key={`${billboard.startedAtMs}-${billboard.expiresAtMs}`}
                className="h-full w-full origin-left bg-[#FFE66D]"
                style={leaseBarStyle}
              />
            </div>
          </div>
        </footer>
      )}
    </div>
  );
};
