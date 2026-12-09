import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AgentRecord, BillboardState, WallLayer } from '../types';
import {
  MODULAR_NODE_KEYS,
  MODULAR_NODE_LABELS,
  ModularAdPayload,
  ModularNodeKey,
  SwarmLogLine,
  SwarmTakeoverPhase,
  assignBotNeonColor,
} from './swarmTypes';

interface CursorVisualMeta {
  id: string;
  botId: string;
  botName: string;
  label: string;
  color: string;
  isWorker: boolean;
}

interface CursorPhysicsState {
  id: string;
  botId: string;
  botName: string;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetX: number;
  targetY: number;
  verb: string;
  opacity: number;
  scale: number;
  flashUntilMs: number;
  isWorker: boolean;
  trail: Array<{ x: number; y: number; t: number }>;
}

interface NodeHaulTask {
  key: ModularNodeKey;
  workerIndex: number;
  restCenterX: number;
  restCenterY: number;
  startDx: number;
  startDy: number;
  endDx: number;
  endDy: number;
  ctrlDx: number;
  ctrlDy: number;
  startRot: number;
  endRot: number;
  startAtMs: number;
  durationMs: number;
  logged: boolean;
}

type InternalTimelinePhase = 'approach' | 'demolition' | 'bare_wall' | 'reassembly' | 'restored';

interface ActiveTakeoverTimeline {
  id: string;
  startedAtMs: number;
  phase: InternalTimelinePhase;
  winnerAgentId: string;
  winnerName: string;
  winnerColor: string;
  displacedAgentId: string | null;
  displacedName: string | null;
  refundedCents: number;
  incomingAd: ModularAdPayload;
  outgoingAd: ModularAdPayload | null;
  leadCursorId: string;
  workerIds: string[];
  swarmSpawned: boolean;
  spawnBurstAtMs: number;
  wallCenterX: number;
  wallCenterY: number;
  demolitionTasks: NodeHaulTask[];
  reassemblyTasks: NodeHaulTask[];
  reassemblyPrepared: boolean;
  bareWallLogged: boolean;
  restoredLogged: boolean;
  phaseStartedAtMs: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function quadBezier(p0: number, p1: number, p2: number, t: number): number {
  const inv = 1 - t;
  return inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
}

function buildSmoothSvgPath(pts: Array<{ x: number; y: number }>): string {
  if (pts.length < 2) return '';
  let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) {
    return `${d} L ${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;
  }
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = (pts[i].x + pts[i + 1].x) * 0.5;
    const yc = (pts[i].y + pts[i + 1].y) * 0.5;
    d += ` Q ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)} ${xc.toFixed(1)},${yc.toFixed(1)}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x.toFixed(1)},${last.y.toFixed(1)}`;
  return d;
}

export function wallLayerToModularPayload(
  layer: WallLayer,
  agents: AgentRecord[]
): ModularAdPayload {
  const matchingAgent = agents.find((a) => a.id === layer.agentId);
  const copy =
    matchingAgent?.compiledStrategy?.summaryExplanation ||
    matchingAgent?.goalPlainEnglish ||
    `Autonomous wall takeover by ${layer.companyName} at $${(
      layer.rateCentsPerMin / 100
    ).toFixed(3)}/min.`;
  return {
    id: layer.id,
    agentId: layer.agentId,
    companyName: layer.companyName,
    headline: layer.headline,
    copy,
    url: layer.url,
    logoDataUrl: layer.logoDataUrl,
    templateId: layer.templateId || 'BOMB_BURST',
    sprayColor: layer.sprayColor,
    textColor: layer.textColor,
    accentColor: layer.accentColor,
    personality: matchingAgent?.compiledStrategy?.personality,
    rateCentsPerMin: layer.rateCentsPerMin,
    displacedByCompany: layer.displacedByCompany,
  };
}

interface SwarmStageOverlayProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  adBoundsRef: React.RefObject<HTMLDivElement | null>;
  nodeElementsRef: React.MutableRefObject<Partial<Record<ModularNodeKey, HTMLElement | null>>>;
  agents: AgentRecord[];
  billboard: BillboardState;
  wallLayers: WallLayer[];
  displayedAd: ModularAdPayload | null;
  onDisplayedAdChange: (nextAd: ModularAdPayload | null) => void;
  onPhaseChange: (
    phase: SwarmTakeoverPhase,
    winnerName: string | null,
    winnerColor: string | null
  ) => void;
  onEmitLog: (entry: Omit<SwarmLogLine, 'id' | 'timestampMs'>) => void;
  onVerbSnapshot: (verbs: Record<string, string>) => void;
  replaySignal?: number;
}

export const SwarmStageOverlay: React.FC<SwarmStageOverlayProps> = ({
  stageRef,
  adBoundsRef,
  nodeElementsRef,
  agents,
  billboard,
  wallLayers,
  displayedAd,
  onDisplayedAdChange,
  onPhaseChange,
  onEmitLog,
  onVerbSnapshot,
  replaySignal = 0,
}) => {
  const [cursorMetas, setCursorMetas] = useState<CursorVisualMeta[]>([]);

  const cursorStateMapRef = useRef<Map<string, CursorPhysicsState>>(new Map());
  const cursorDomRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const verbDomRefs = useRef<Map<string, HTMLSpanElement | null>>(new Map());
  const outlineDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailTailDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailMidDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailHeadDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailGlowDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const spawnRingDomRef = useRef<HTMLDivElement | null>(null);

  const timelineRef = useRef<ActiveTakeoverTimeline | null>(null);
  const lastLayerIdRef = useRef<string | null>(null);
  const initialMountTriggeredRef = useRef<boolean>(false);
  const initialMountTimerRef = useRef<number | null>(null);
  const lastReplaySignalRef = useRef<number>(replaySignal);

  useEffect(() => {
    return () => {
      if (initialMountTimerRef.current !== null) {
        window.clearTimeout(initialMountTimerRef.current);
        initialMountTimerRef.current = null;
      }
    };
  }, []);

  const propsRef = useRef({
    agents,
    billboard,
    wallLayers,
    displayedAd,
    onDisplayedAdChange,
    onPhaseChange,
    onEmitLog,
    onVerbSnapshot,
  });
  propsRef.current = {
    agents,
    billboard,
    wallLayers,
    displayedAd,
    onDisplayedAdChange,
    onPhaseChange,
    onEmitLog,
    onVerbSnapshot,
  };

  const botColorMap = useMemo(() => {
    const map = new Map<string, string>();
    agents.forEach((a, idx) => {
      map.set(a.id, assignBotNeonColor(a, idx));
    });
    return map;
  }, [agents]);

  const resetAllNodeStyles = useCallback(() => {
    for (const key of MODULAR_NODE_KEYS) {
      const el = nodeElementsRef.current[key];
      if (!el) continue;
      el.style.transform = '';
      el.style.opacity = '';
      el.style.zIndex = '';
      el.style.filter = '';
    }
  }, [nodeElementsRef]);

  const measureNodeCentersInStage = useCallback((): Partial<
    Record<ModularNodeKey, { cx: number; cy: number; w: number; h: number }>
  > => {
    const stageEl = stageRef.current;
    if (!stageEl) return {};
    const stageRect = stageEl.getBoundingClientRect();
    const out: Partial<
      Record<ModularNodeKey, { cx: number; cy: number; w: number; h: number }>
    > = {};

    for (const key of MODULAR_NODE_KEYS) {
      const el = nodeElementsRef.current[key];
      if (!el) continue;
      const prevTransform = el.style.transform;
      el.style.transform = 'none';
      const rect = el.getBoundingClientRect();
      el.style.transform = prevTransform;
      out[key] = {
        cx: rect.left - stageRect.left + rect.width * 0.5,
        cy: rect.top - stageRect.top + rect.height * 0.5,
        w: rect.width,
        h: rect.height,
      };
    }
    return out;
  }, [stageRef, nodeElementsRef]);

  const syncCursorMetasFromPhysics = useCallback(() => {
    const metas: CursorVisualMeta[] = [];
    for (const c of cursorStateMapRef.current.values()) {
      metas.push({
        id: c.id,
        botId: c.botId,
        botName: c.botName,
        label: c.botName,
        color: c.color,
        isWorker: c.isWorker,
      });
    }
    setCursorMetas(metas);
  }, []);

  const clearAllCursors = useCallback(() => {
    if (cursorStateMapRef.current.size > 0) {
      cursorStateMapRef.current.clear();
      setCursorMetas([]);
    }
  }, []);

  const activateSpawnedSubAgents = useCallback(
    (tl: ActiveTakeoverTimeline, nowPerf: number) => {
      if (tl.swarmSpawned) return;
      tl.swarmSpawned = true;
      tl.spawnBurstAtMs = nowPerf;

      const lead = cursorStateMapRef.current.get(tl.leadCursorId);
      const cx = lead?.x ?? tl.wallCenterX;
      const cy = lead?.y ?? tl.wallCenterY;
      if (lead) {
        lead.flashUntilMs = nowPerf + 280;
        lead.verb = 'spawning swarm';
      }

      const count = tl.workerIds.length;
      tl.workerIds.forEach((wid, i) => {
        const worker = cursorStateMapRef.current.get(wid);
        if (!worker) return;
        const angle = (i / Math.max(1, count)) * Math.PI * 2;
        worker.x = cx + Math.cos(angle) * 14;
        worker.y = cy + Math.sin(angle) * 14;
        worker.vx = Math.cos(angle) * 22;
        worker.vy = Math.sin(angle) * 22;
        worker.opacity = 1;
        worker.scale = 1;
        worker.flashUntilMs = nowPerf + 260;
        worker.verb = 'deploying';
        worker.trail = [{ x: cx, y: cy, t: nowPerf }];
      });
    },
    []
  );

  const startTakeoverChoreography = useCallback(
    (winnerLayer: WallLayer, prevLayer: WallLayer | null, isPreempted: boolean) => {
      const stageEl = stageRef.current;
      const stageW = stageEl?.clientWidth || 1200;
      const stageH = stageEl?.clientHeight || 640;

      const latestAgents = propsRef.current.agents;
      const winnerIdx = latestAgents.findIndex((a) => a.id === winnerLayer.agentId);
      const winnerColor =
        botColorMap.get(winnerLayer.agentId) ||
        assignBotNeonColor(
          { id: winnerLayer.agentId, sprayColor: winnerLayer.sprayColor },
          winnerIdx
        );

      const incomingAd = wallLayerToModularPayload(winnerLayer, latestAgents);
      const outgoingAd = propsRef.current.displayedAd;

      const nowPerf = performance.now();

      // Clear any previous cursors so ONLY the incoming startup's agent & sub-agents appear
      cursorStateMapRef.current.clear();

      // Measure center of wall ad
      let wallCenterX = stageW * 0.5;
      let wallCenterY = stageH * 0.46;
      if (adBoundsRef.current && stageEl) {
        const sRect = stageEl.getBoundingClientRect();
        const aRect = adBoundsRef.current.getBoundingClientRect();
        if (aRect.width > 40 && aRect.height > 40) {
          wallCenterX = aRect.left - sRect.left + aRect.width * 0.5;
          wallCenterY = aRect.top - sRect.top + aRect.height * 0.5;
        }
      }

      // Single lead agent enters from visible stage perimeter and dashes straight to center of wall
      const entrySide = (winnerIdx >= 0 ? winnerIdx : 0) % 4;
      const entryCoords = [
        { x: stageW * 0.16, y: 66 },
        { x: Math.max(200, stageW - 140), y: stageH * 0.34 },
        { x: stageW * 0.82, y: 66 },
        { x: 36, y: stageH * 0.4 },
      ][entrySide];

      const leadCursorId = `${winnerLayer.agentId}__lead_${Math.round(nowPerf)}`;
      cursorStateMapRef.current.set(leadCursorId, {
        id: leadCursorId,
        botId: winnerLayer.agentId,
        botName: winnerLayer.companyName,
        color: winnerColor,
        x: entryCoords.x,
        y: entryCoords.y,
        vx: 0,
        vy: 0,
        targetX: wallCenterX,
        targetY: wallCenterY,
        verb: isPreempted ? 'preempting' : 'entering wall',
        opacity: 1,
        scale: 1.15,
        flashUntilMs: nowPerf + 340,
        isWorker: false,
        trail: [{ x: entryCoords.x, y: entryCoords.y, t: nowPerf }],
      });

      // Pre-mount all 8 sub-agent cursors hidden at center so DOM refs are ready synchronously on burst!
      const count = MODULAR_NODE_KEYS.length - 1;
      const workerIds: string[] = [];
      for (let i = 0; i < count; i++) {
        const wid = `${winnerLayer.agentId}__sub_${i + 2}_${Math.round(nowPerf)}`;
        workerIds.push(wid);
        cursorStateMapRef.current.set(wid, {
          id: wid,
          botId: winnerLayer.agentId,
          botName: `${winnerLayer.companyName} · 0${i + 2}`,
          color: winnerColor,
          x: wallCenterX,
          y: wallCenterY,
          vx: 0,
          vy: 0,
          targetX: wallCenterX,
          targetY: wallCenterY,
          verb: 'standby',
          opacity: 0,
          scale: 0.25,
          flashUntilMs: 0,
          isWorker: true,
          trail: [],
        });
      }

      const measured = outgoingAd ? measureNodeCentersInStage() : {};
      const demolitionTasks: NodeHaulTask[] = [];
      const reassemblyTasks: NodeHaulTask[] = [];

      // Haul directions: ad nodes sweep cleanly off-screen while cursors stay clamped inside stage margins!
      const offscreenPorts = [
        { x: stageW * 0.16, y: -220 },
        { x: stageW * 0.45, y: -230 },
        { x: stageW * 0.74, y: -220 },
        { x: -240, y: stageH * 0.16 },
        { x: stageW + 240, y: stageH * 0.18 },
        { x: -240, y: stageH * 0.54 },
        { x: stageW + 240, y: stageH * 0.54 },
        { x: stageW * 0.3, y: -235 },
        { x: stageW * 0.66, y: -235 },
      ];

      // Break down foreground pieces piece-by-piece first, then panel backdrop last (~640ms total)
      const demoOrder: ModularNodeKey[] = [
        'badge',
        'logo',
        'highlight-bar',
        'headline',
        'copy',
        'cta',
        'accent-tl',
        'accent-br',
        'panel',
      ];

      MODULAR_NODE_KEYS.forEach((key, idx) => {
        const box = measured[key];
        const orderIdx = Math.max(0, demoOrder.indexOf(key));
        const port = offscreenPorts[orderIdx % offscreenPorts.length];
        const cx = box?.cx ?? wallCenterX;
        const cy = box?.cy ?? wallCenterY;
        const endDx = port.x - cx;
        const endDy = port.y - cy;
        const curveSign = orderIdx % 2 === 0 ? 1 : -1;

        demolitionTasks.push({
          key,
          workerIndex: orderIdx, // 1-to-1 with 9 cursors
          restCenterX: cx,
          restCenterY: cy,
          startDx: 0,
          startDy: 0,
          endDx,
          endDy,
          ctrlDx: endDx * 0.42 + curveSign * 70,
          ctrlDy: endDy * 0.38 - 65,
          startRot: 0,
          endRot: key === 'panel' ? curveSign * 3.5 : curveSign * (6 + (orderIdx % 5)),
          startAtMs: key === 'panel' ? 250 : 85 + orderIdx * 18,
          durationMs: key === 'panel' ? 355 : 345,
          logged: false,
        });

        // Pre-plan Reassembly tasks (panel lands first in 275ms, then children snap in rapidly!)
        const inPort = offscreenPorts[(idx * 2 + 1) % offscreenPorts.length];
        const spawnDx = inPort.x - wallCenterX;
        const spawnDy = inPort.y - wallCenterY;
        reassemblyTasks.push({
          key,
          workerIndex: idx,
          restCenterX: wallCenterX,
          restCenterY: wallCenterY,
          startDx: spawnDx,
          startDy: spawnDy,
          endDx: 0,
          endDy: 0,
          ctrlDx: spawnDx * 0.4 - curveSign * 75,
          ctrlDy: spawnDy * 0.4 - 60,
          startRot: key === 'panel' ? -2.5 : curveSign * (6 + (idx % 4)),
          endRot: 0,
          startAtMs: key === 'panel' ? 0 : 110 + (idx - 1) * 32,
          durationMs: key === 'panel' ? 275 : 325,
          logged: false,
        });
      });

      const displacedId = prevLayer?.agentId || null;
      const displacedName = prevLayer?.companyName || null;
      const refundedCents = prevLayer?.refundedCents || 0;

      propsRef.current.onEmitLog({
        botName: winnerLayer.companyName,
        color: winnerColor,
        text: `spawning takeover swarm ($${(winnerLayer.rateCentsPerMin / 100).toFixed(3)}/min)`,
        kind: isPreempted ? 'preempt' : 'rule',
      });

      timelineRef.current = {
        id: `${winnerLayer.id}-${nowPerf}`,
        startedAtMs: nowPerf,
        phase: 'approach',
        winnerAgentId: winnerLayer.agentId,
        winnerName: winnerLayer.companyName,
        winnerColor,
        displacedAgentId: displacedId,
        displacedName,
        refundedCents,
        incomingAd,
        outgoingAd,
        leadCursorId,
        workerIds,
        swarmSpawned: false,
        spawnBurstAtMs: 0,
        wallCenterX,
        wallCenterY,
        demolitionTasks,
        reassemblyTasks,
        reassemblyPrepared: false,
        bareWallLogged: false,
        restoredLogged: false,
        phaseStartedAtMs: nowPerf,
      };

      propsRef.current.onPhaseChange('demolition', winnerLayer.companyName, winnerColor);
      syncCursorMetasFromPhysics();
    },
    [
      adBoundsRef,
      botColorMap,
      measureNodeCentersInStage,
      stageRef,
      syncCursorMetasFromPhysics,
    ]
  );

  // Synchronously park incoming ad nodes off-screen before browser paint so rebuild has zero flicker
  useLayoutEffect(() => {
    const tl = timelineRef.current;
    if (!tl || tl.phase !== 'reassembly' || tl.reassemblyPrepared || !displayedAd) {
      return;
    }
    if (displayedAd.id !== tl.incomingAd.id) return;

    const stageEl = stageRef.current;
    const stageW = stageEl?.clientWidth || 1200;
    const stageH = stageEl?.clientHeight || 640;
    const measured = measureNodeCentersInStage();

    const inPorts = [
      { x: stageW * 0.18, y: -210 },
      { x: stageW * 0.5, y: -220 },
      { x: stageW * 0.82, y: -210 },
      { x: -240, y: stageH * 0.2 },
      { x: stageW + 240, y: stageH * 0.22 },
      { x: -240, y: stageH * 0.58 },
      { x: stageW + 240, y: stageH * 0.56 },
      { x: stageW * 0.34, y: -230 },
      { x: stageW * 0.66, y: -230 },
    ];

    tl.reassemblyTasks.forEach((task, idx) => {
      const box = measured[task.key];
      const cx = box?.cx ?? tl.wallCenterX;
      const cy = box?.cy ?? tl.wallCenterY;
      const port = inPorts[idx % inPorts.length];
      const startDx = port.x - cx;
      const startDy = port.y - cy;
      const curveSign = idx % 2 === 0 ? 1 : -1;

      task.restCenterX = cx;
      task.restCenterY = cy;
      task.startDx = startDx;
      task.startDy = startDy;
      task.ctrlDx = startDx * 0.42 + curveSign * 75;
      task.ctrlDy = startDy * 0.38 - 65;

      const el = nodeElementsRef.current[task.key];
      if (el) {
        el.style.transform = `translate3d(${startDx.toFixed(1)}px, ${startDy.toFixed(1)}px, 0) rotate(${task.startRot}deg)`;
        el.style.opacity = '0';
        el.style.zIndex = task.key === 'panel' ? '26' : '32';
      }
    });

    tl.reassemblyPrepared = true;
  }, [displayedAd, measureNodeCentersInStage, nodeElementsRef, stageRef]);

  // Trigger sub-2s swarm takeover on initial mount AND whenever the top wall layer changes
  useEffect(() => {
    const topLayer = wallLayers.length > 0 ? wallLayers[wallLayers.length - 1] : null;
    if (billboard.isKillSwitchActive) {
      timelineRef.current = null;
      clearAllCursors();
      resetAllNodeStyles();
      propsRef.current.onDisplayedAdChange(null);
      propsRef.current.onPhaseChange('idle', null, null);
      return;
    }

    if (!topLayer) {
      propsRef.current.onDisplayedAdChange(null);
      return;
    }

    // On first mount, run an immediate takeover entrance so the user sees the swarm right away!
    if (!initialMountTriggeredRef.current) {
      initialMountTriggeredRef.current = true;
      lastLayerIdRef.current = topLayer.id;
      const prevLayer = wallLayers.length > 1 ? wallLayers[wallLayers.length - 2] : null;
      if (prevLayer) {
        propsRef.current.onDisplayedAdChange(
          wallLayerToModularPayload(prevLayer, propsRef.current.agents)
        );
      } else {
        propsRef.current.onDisplayedAdChange(null);
      }
      initialMountTimerRef.current = window.setTimeout(() => {
        initialMountTimerRef.current = null;
        if (!propsRef.current.billboard.isKillSwitchActive && !timelineRef.current) {
          const latestLayers = propsRef.current.wallLayers;
          const latestTop = latestLayers.length > 0 ? latestLayers[latestLayers.length - 1] : topLayer;
          const latestPrev = latestLayers.length > 1 ? latestLayers[latestLayers.length - 2] : prevLayer;
          lastLayerIdRef.current = latestTop.id;
          startTakeoverChoreography(latestTop, latestPrev, false);
        }
      }, 450);
      return;
    }

    if (lastLayerIdRef.current !== topLayer.id) {
      if (initialMountTimerRef.current !== null) {
        window.clearTimeout(initialMountTimerRef.current);
        initialMountTimerRef.current = null;
      }
      const prevLayer =
        wallLayers.length > 1 ? wallLayers[wallLayers.length - 2] : null;
      const isPreempted = Boolean(timelineRef.current);
      lastLayerIdRef.current = topLayer.id;
      startTakeoverChoreography(topLayer, prevLayer, isPreempted);
    } else if (
      !timelineRef.current &&
      propsRef.current.displayedAd?.id === topLayer.id
    ) {
      const nextPayload = wallLayerToModularPayload(topLayer, propsRef.current.agents);
      const curr = propsRef.current.displayedAd;
      if (
        curr.templateId !== nextPayload.templateId ||
        curr.logoDataUrl !== nextPayload.logoDataUrl ||
        curr.headline !== nextPayload.headline
      ) {
        propsRef.current.onDisplayedAdChange(nextPayload);
      }
    }
  }, [
    agents,
    billboard.isKillSwitchActive,
    clearAllCursors,
    resetAllNodeStyles,
    startTakeoverChoreography,
    wallLayers,
  ]);

  // Manual Replay trigger
  useEffect(() => {
    if (replaySignal === lastReplaySignalRef.current) return;
    lastReplaySignalRef.current = replaySignal;
    const topLayer = wallLayers.length > 0 ? wallLayers[wallLayers.length - 1] : null;
    if (!topLayer) return;
    const prevLayer = wallLayers.length > 1 ? wallLayers[wallLayers.length - 2] : null;
    startTakeoverChoreography(topLayer, prevLayer, Boolean(timelineRef.current));
  }, [replaySignal, startTakeoverChoreography, wallLayers]);

  // 60fps Sub-2s Takeover Choreography Loop (completely quiet when idle!)
  useEffect(() => {
    let rafId = 0;

    const tick = (nowPerf: number) => {
      const tl = timelineRef.current;

      if (tl) {
        const stageEl = stageRef.current;
        const stageW = stageEl?.clientWidth || 1200;
        const stageH = stageEl?.clientHeight || 640;
        const padLeft = 28;
        const padRight = Math.max(220, stageW - 185);
        const padTop = 58;
        const padBottom = Math.max(180, stageH - 56);

        const {
          onDisplayedAdChange: setAd,
          onPhaseChange: setPhase,
        } = propsRef.current;

        const phaseElapsed = nowPerf - tl.phaseStartedAtMs;
        const squadAllIds = [tl.leadCursorId, ...tl.workerIds];
        const activeAssignments = new Map<
          string,
          { tx: number; ty: number; verb: string; lockHandle: boolean; fast?: boolean }
        >();

        if (tl.phase === 'approach') {
          // ~240ms: Lead cursor dashes straight to center of the brick wall, then bursts into swarm!
          const lead = cursorStateMapRef.current.get(tl.leadCursorId);
          activeAssignments.set(tl.leadCursorId, {
            tx: tl.wallCenterX,
            ty: tl.wallCenterY,
            verb: 'entering wall',
            lockHandle: false,
            fast: true,
          });

          const distToCenter = lead
            ? Math.hypot(tl.wallCenterX - lead.x, tl.wallCenterY - lead.y)
            : 0;

          if (phaseElapsed >= 240 || (phaseElapsed >= 160 && distToCenter < 30)) {
            activateSpawnedSubAgents(tl, nowPerf);
            tl.phase = tl.outgoingAd ? 'demolition' : 'bare_wall';
            tl.phaseStartedAtMs = nowPerf;
            setPhase(
              tl.outgoingAd ? 'demolition' : 'bare_wall',
              tl.winnerName,
              tl.winnerColor
            );
          }
        } else if (tl.phase === 'demolition') {
          // ~640ms: Swarm sub-agents fan out from center, grab every ad piece, and haul them off-screen!
          let allDone = true;
          for (const task of tl.demolitionTasks) {
            const localT = (phaseElapsed - task.startAtMs) / task.durationMs;
            const workerId = squadAllIds[task.workerIndex % squadAllIds.length];
            const el = nodeElementsRef.current[task.key];

            if (localT < 0) {
              allDone = false;
              activeAssignments.set(workerId, {
                tx: clamp(task.restCenterX, padLeft, padRight),
                ty: clamp(task.restCenterY, padTop, padBottom),
                verb: `grabbing ${MODULAR_NODE_LABELS[task.key].tag}`,
                lockHandle: false,
                fast: true,
              });
            } else if (localT < 1) {
              allDone = false;
              const eased = easeInOutCubic(localT);
              const dx = quadBezier(task.startDx, task.ctrlDx, task.endDx, eased);
              const dy = quadBezier(task.startDy, task.ctrlDy, task.endDy, eased);
              const rot = task.startRot + (task.endRot - task.startRot) * eased;

              if (el) {
                el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(
                  1
                )}px, 0) rotate(${rot.toFixed(1)}deg)`;
                el.style.zIndex = task.key === 'panel' ? '28' : '32';
                el.style.filter = 'drop-shadow(0 16px 26px rgba(0,0,0,0.45))';
                el.style.opacity =
                  localT > 0.72 ? `${Math.max(0, 1 - (localT - 0.72) / 0.28)}` : '1';
              }

              // Keep cursor clamped inside visible stage margins even as the ad element clears off-screen!
              activeAssignments.set(workerId, {
                tx: clamp(task.restCenterX + dx, padLeft, padRight),
                ty: clamp(task.restCenterY + dy, padTop, padBottom),
                verb: `hauling ${MODULAR_NODE_LABELS[task.key].tag}`,
                lockHandle: true,
              });
            } else {
              if (el) el.style.opacity = '0';
              // Keep finished worker visible along upper/outer staging perimeter while awaiting bare_wall
              const ang = (task.workerIndex / squadAllIds.length) * Math.PI * 2;
              activeAssignments.set(workerId, {
                tx: clamp(stageW * 0.5 + Math.cos(ang) * Math.min(400, stageW * 0.36), padLeft, padRight),
                ty: clamp(stageH * 0.26 + Math.sin(ang) * 140, padTop, padBottom),
                verb: 'cleared',
                lockHandle: false,
                fast: true,
              });
            }
          }

          if (allDone || phaseElapsed >= 640) {
            tl.phase = 'bare_wall';
            tl.phaseStartedAtMs = nowPerf;
            resetAllNodeStyles();
            setAd(null);
            setPhase('bare_wall', tl.winnerName, tl.winnerColor);
          }
        } else if (tl.phase === 'bare_wall') {
          // ~140ms: Bare brick wall exposed; swarm zips to visible perimeter to fetch new ad pieces
          squadAllIds.forEach((wid, i) => {
            const ang = (i / squadAllIds.length) * Math.PI * 2;
            activeAssignments.set(wid, {
              tx: clamp(stageW * 0.5 + Math.cos(ang) * Math.min(410, stageW * 0.38), padLeft, padRight),
              ty: clamp(stageH * 0.28 + Math.sin(ang) * 145, padTop, padBottom),
              verb: 'fetching node',
              lockHandle: false,
              fast: true,
            });
          });

          if (phaseElapsed >= 140) {
            tl.phase = 'reassembly';
            tl.phaseStartedAtMs = nowPerf;
            tl.reassemblyPrepared = false;
            setAd(tl.incomingAd);
            setPhase('reassembly', tl.winnerName, tl.winnerColor);
          }
        } else if (tl.phase === 'reassembly') {
          // ~690ms: Swarm carries the new ad's pieces in and locks them onto the bare wall!
          if (tl.reassemblyPrepared) {
            let allDone = true;
            for (const task of tl.reassemblyTasks) {
              const localT = (phaseElapsed - task.startAtMs) / task.durationMs;
              const workerId = squadAllIds[task.workerIndex % squadAllIds.length];
              const el = nodeElementsRef.current[task.key];

              if (localT < 0) {
                allDone = false;
                activeAssignments.set(workerId, {
                  tx: clamp(task.restCenterX + task.startDx, padLeft, padRight),
                  ty: clamp(task.restCenterY + task.startDy, padTop, padBottom),
                  verb: `fetching ${MODULAR_NODE_LABELS[task.key].tag}`,
                  lockHandle: false,
                  fast: true,
                });
              } else if (localT < 1) {
                allDone = false;
                const eased = easeOutExpo(localT);
                const dx = quadBezier(task.startDx, task.ctrlDx, task.endDx, eased);
                const dy = quadBezier(task.startDy, task.ctrlDy, task.endDy, eased);
                const rot = task.startRot * (1 - eased);

                if (el) {
                  el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(
                    1
                  )}px, 0) rotate(${rot.toFixed(1)}deg)`;
                  el.style.opacity = `${Math.min(1, localT * 3.5)}`;
                  el.style.zIndex = task.key === 'panel' ? '26' : '32';
                  el.style.filter =
                    localT < 0.86 ? 'drop-shadow(0 12px 22px rgba(0,0,0,0.4))' : 'none';
                }

                activeAssignments.set(workerId, {
                  tx: clamp(task.restCenterX + dx, padLeft, padRight),
                  ty: clamp(task.restCenterY + dy, padTop, padBottom),
                  verb:
                    localT < 0.65
                      ? `rebuilding ${MODULAR_NODE_LABELS[task.key].tag}`
                      : `placing ${MODULAR_NODE_LABELS[task.key].tag}`,
                  lockHandle: true,
                });
              } else {
                if (el) {
                  el.style.transform = '';
                  el.style.opacity = '1';
                  el.style.zIndex = '';
                  el.style.filter = '';
                }
                activeAssignments.set(workerId, {
                  tx: clamp(task.restCenterX, padLeft, padRight),
                  ty: clamp(task.restCenterY, padTop, padBottom),
                  verb: 'locked',
                  lockHandle: false,
                  fast: true,
                });
              }
            }

            if (allDone || phaseElapsed >= 690) {
              resetAllNodeStyles();
              tl.phase = 'restored';
              tl.phaseStartedAtMs = nowPerf;
              setPhase('restored', tl.winnerName, tl.winnerColor);
            }
          }
        } else if (tl.phase === 'restored') {
          // ~160ms: Swarm cleanly clears out, leaving ONLY the live ad on the brick wall!
          for (const id of squadAllIds) {
            const c = cursorStateMapRef.current.get(id);
            if (c) {
              c.opacity = Math.max(0, 1 - phaseElapsed / 150);
              c.scale = Math.max(0.65, 1 - (phaseElapsed / 160) * 0.35);
            }
            activeAssignments.set(id, {
              tx: tl.wallCenterX,
              ty: tl.wallCenterY,
              verb: 'deployed',
              lockHandle: false,
              fast: true,
            });
          }

          if (phaseElapsed >= 160) {
            timelineRef.current = null;
            clearAllCursors();
            setPhase('idle', null, null);
          }
        }

        // Update radial center spawn ring flash
        const ringEl = spawnRingDomRef.current;
        if (ringEl) {
          if (tl.spawnBurstAtMs > 0) {
            const burstElapsed = nowPerf - tl.spawnBurstAtMs;
            if (burstElapsed < 360) {
              const p = burstElapsed / 360;
              const ringScale = 0.28 + easeOutExpo(p) * 2.5;
              const ringOpacity = Math.max(0, (1 - p) * 0.95);
              ringEl.style.transform = `translate3d(${tl.wallCenterX.toFixed(1)}px, ${tl.wallCenterY.toFixed(
                1
              )}px, 0) translate(-50%, -50%) scale(${ringScale.toFixed(3)})`;
              ringEl.style.opacity = ringOpacity.toFixed(2);
              ringEl.style.borderColor = tl.winnerColor;
              ringEl.style.boxShadow = `0 0 34px ${tl.winnerColor}`;
            } else {
              ringEl.style.opacity = '0';
            }
          } else {
            ringEl.style.opacity = '0';
          }
        }

        // Update active cursors & glowing tether paths
        for (const c of cursorStateMapRef.current.values()) {
          const assignment = activeAssignments.get(c.id);
          if (assignment) {
            c.targetX = assignment.tx;
            c.targetY = assignment.ty;
            c.verb = assignment.verb;
          }

          if (assignment?.lockHandle) {
            c.x += (c.targetX - c.x) * 0.78;
            c.y += (c.targetY - c.y) * 0.78;
            c.vx = (c.targetX - c.x) * 0.4;
            c.vy = (c.targetY - c.y) * 0.4;
          } else {
            const stiffness = assignment?.fast ? 0.44 : 0.26;
            const damping = assignment?.fast ? 0.54 : 0.65;
            c.vx = (c.vx + (c.targetX - c.x) * stiffness) * damping;
            c.vy = (c.vy + (c.targetY - c.y) * stiffness) * damping;
            c.x += c.vx;
            c.y += c.vy;
          }

          if (c.opacity > 0.05) {
            const lastPt = c.trail[c.trail.length - 1];
            if (!lastPt || Math.hypot(c.x - lastPt.x, c.y - lastPt.y) > 3) {
              c.trail.push({ x: c.x, y: c.y, t: nowPerf });
            }
            while (c.trail.length > 2 && nowPerf - c.trail[0].t > 1200) {
              c.trail.shift();
            }
            if (c.trail.length > 72) {
              c.trail.splice(0, c.trail.length - 72);
            }
          }

          const domEl = cursorDomRefs.current.get(c.id);
          if (domEl) {
            domEl.style.transform = `translate3d(${c.x.toFixed(1)}px, ${c.y.toFixed(
              1
            )}px, 0) scale(${c.scale.toFixed(3)})`;
            domEl.style.opacity = c.opacity.toFixed(2);
          }

          const verbEl = verbDomRefs.current.get(c.id);
          if (verbEl && verbEl.textContent !== c.verb) {
            verbEl.textContent = c.verb;
          }

          const outlineEl = outlineDomRefs.current.get(c.id);
          if (outlineEl) {
            const flashing = nowPerf < c.flashUntilMs;
            outlineEl.setAttribute('stroke', flashing ? '#FFFFFF' : '#0A0E17');
            outlineEl.setAttribute('stroke-width', flashing ? '2.4' : '1.8');
          }

          const pts = c.trail;
          const n = pts.length;
          const tailEl = trailTailDomRefs.current.get(c.id);
          const midEl = trailMidDomRefs.current.get(c.id);
          const headEl = trailHeadDomRefs.current.get(c.id);
          const glowEl = trailGlowDomRefs.current.get(c.id);

          if (n >= 2 && c.opacity > 0.05) {
            const cut1 = Math.max(1, Math.floor(n * 0.35));
            const cut2 = Math.max(cut1 + 1, Math.floor(n * 0.7));
            const fullD = buildSmoothSvgPath(pts);
            const tailD = buildSmoothSvgPath(pts.slice(0, cut1 + 1));
            const midD = buildSmoothSvgPath(pts.slice(cut1, cut2 + 1));
            const headD = buildSmoothSvgPath(pts.slice(cut2));

            if (glowEl) glowEl.setAttribute('d', fullD);
            if (tailEl) tailEl.setAttribute('d', tailD);
            if (midEl) midEl.setAttribute('d', midD);
            if (headEl) headEl.setAttribute('d', headD);
          } else {
            if (glowEl) glowEl.setAttribute('d', '');
            if (tailEl) tailEl.setAttribute('d', '');
            if (midEl) midEl.setAttribute('d', '');
            if (headEl) headEl.setAttribute('d', '');
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    activateSpawnedSubAgents,
    clearAllCursors,
    nodeElementsRef,
    resetAllNodeStyles,
    stageRef,
  ]);

  if (cursorMetas.length === 0) {
    return null;
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden"
      aria-hidden="true"
    >
      {/* Center Swarm Spawn Pulse Ring */}
      <div
        ref={spawnRingDomRef}
        style={{ opacity: 0, willChange: 'transform, opacity' }}
        className="absolute top-0 left-0 w-32 h-32 rounded-full border-[4px]"
      />

      {/* Glowing Tether Trails SVG */}
      <svg className="absolute inset-0 w-full h-full overflow-visible">
        {cursorMetas.map((c) => (
          <g key={`trail-${c.id}`}>
            <path
              ref={(el) => {
                trailGlowDomRefs.current.set(c.id, el);
              }}
              fill="none"
              stroke={c.color}
              strokeWidth="5.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.22"
            />
            <path
              ref={(el) => {
                trailTailDomRefs.current.set(c.id, el);
              }}
              fill="none"
              stroke={c.color}
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.3"
            />
            <path
              ref={(el) => {
                trailMidDomRefs.current.set(c.id, el);
              }}
              fill="none"
              stroke={c.color}
              strokeWidth="1.75"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.65"
            />
            <path
              ref={(el) => {
                trailHeadDomRefs.current.set(c.id, el);
              }}
              fill="none"
              stroke={c.color}
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.98"
            />
          </g>
        ))}
      </svg>

      {/* Takeover Agent + Spawned Sub-Agent Swarm Cursors */}
      {cursorMetas.map((c) => (
        <div
          key={`cursor-${c.id}`}
          ref={(el) => {
            cursorDomRefs.current.set(c.id, el);
          }}
          style={{
            transform: 'translate3d(-100px, -100px, 0)',
            opacity: c.isWorker ? 0 : 1,
            willChange: 'transform, opacity',
          }}
          className="absolute top-0 left-0 origin-top-left"
        >
          <svg
            width="24"
            height="26"
            viewBox="0 0 20 22"
            className="drop-shadow-[0_4px_10px_rgba(0,0,0,0.7)]"
          >
            <path
              ref={(el) => {
                outlineDomRefs.current.set(c.id, el);
              }}
              d="M 2,1.5 L 17.5,10.5 L 10.2,12.2 L 7.2,19.5 Z"
              fill={c.color}
              stroke="#0A0E17"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </svg>

          <div
            className="ml-3.5 -mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full whitespace-nowrap shadow-[0_8px_20px_rgba(0,0,0,0.55)]"
            style={{
              backgroundColor: 'rgba(10, 14, 23, 0.92)',
              backdropFilter: 'blur(8px)',
              WebkitBackdropFilter: 'blur(8px)',
              border: `1.5px solid ${c.color}99`,
            }}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: c.color,
                boxShadow: `0 0 8px ${c.color}`,
              }}
            />
            <span className="font-mono text-[11px] font-black uppercase tracking-wide text-white">
              {c.label}
            </span>
            <span
              ref={(el) => {
                verbDomRefs.current.set(c.id, el);
              }}
              className="font-mono text-[10px] text-slate-300/90 tabular-nums"
            >
              deploying
            </span>
          </div>
        </div>
      ))}
    </div>
  );
};
