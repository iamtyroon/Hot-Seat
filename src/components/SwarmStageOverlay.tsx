import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { flushSync } from 'react-dom';
import { AgentRecord, BillboardState, WallLayer } from '../types';
import {
  MODULAR_NODE_KEYS,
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
  verb: string;
  opacity: number;
  scale: number;
  flashUntilMs: number;
  isWorker: boolean;
  trail: Array<{ x: number; y: number; t: number }>;
}

interface AdPartElement {
  el: HTMLElement;
  tag: string;
  nodeKey: ModularNodeKey | null;
  group: number;
}

interface AdPartTask extends AdPartElement {
  // teardown: the block is taken down. placement: the incoming block goes into the same slot.
  kind: 'teardown' | 'placement';
  cx: number;
  cy: number;
  startAtMs: number;
  durationMs: number;
  workerIndex: number;
  // Travel leg: the cursor arcs from fromX/fromY through ctrlX/ctrlY onto the slot centre.
  fromX: number;
  fromY: number;
  ctrlX: number;
  ctrlY: number;
  travelStartAtMs: number;
  // The cursor lands at arriveAtMs, hovers, then acts at startAtMs for durationMs.
  arriveAtMs: number;
  // Block rect relative to the stage: the dotted box drawn while the cursor works on it.
  box: { left: number; top: number; width: number; height: number };
}

type InternalTimelinePhase = 'approach' | 'replace' | 'restored';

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
  leadCursorId: string;
  workerIds: string[];
  swarmSpawned: boolean;
  spawnBurstAtMs: number;
  wallCenterX: number;
  wallCenterY: number;
  replaceParts: AdPartTask[];
  restoredLogged: boolean;
  phaseStartedAtMs: number;
  leadPathFromX: number;
  leadPathFromY: number;
  leadPathCtrlX: number;
  leadPathCtrlY: number;
  exitFrom?: Map<string, { x: number; y: number }>;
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

const MODULAR_DEMO_ORDER: ModularNodeKey[] = [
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

// Full takeover is ~2.9s. Takeovers land every ~7.5s, so the cycle must stay well under that
// or the next takeover preempts it mid-swap.
const APPROACH_MS = 380;
const REPLACE_WINDOW_MS = 2300;
const RESTORE_WINDOW_MS = 220;
// Cursor pauses on a block (dotted box) for this long after each hop, before it acts.
const HOVER_MS = 130;
const DISMANTLE_MS = 150;
const PLACE_MS = 180;
const STEP_GAP_MS = 25;
const LANE_STAGGER_MS = 80;

// Lead + 2 workers: three vertical lanes, so each agent owns a visible strip of the ad.
const SUB_AGENT_COUNT = 2;

/**
 * Collects every visible element of the mounted ad (div / span / svg / img / a / h1 / p ...)
 * in the order the swarm should dismantle it: ad module groups first, leaves before parents.
 */
function collectAdParts(
  root: HTMLElement | null,
  nodeMap: Partial<Record<ModularNodeKey, HTMLElement | null>>
): AdPartElement[] {
  const panelEl = nodeMap.panel;
  const canvas = panelEl?.parentElement ?? null;
  if (!root || !canvas || !root.contains(canvas)) return [];

  const nodeKeyByEl = new Map<HTMLElement, ModularNodeKey>();
  for (const key of MODULAR_NODE_KEYS) {
    const el = nodeMap[key];
    if (el) nodeKeyByEl.set(el, key);
  }

  const entries = Array.from(canvas.querySelectorAll<HTMLElement>('*'))
    .map((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return null;
      const tag = el.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style') return null;
      if (el.namespaceURI === 'http://www.w3.org/2000/svg' && tag !== 'svg') return null;

      let depth = 0;
      let cursor: HTMLElement | null = el;
      while (cursor && cursor !== canvas) {
        depth += 1;
        cursor = cursor.parentElement;
      }

      let group = -1;
      cursor = el;
      while (cursor && cursor !== canvas) {
        const key = nodeKeyByEl.get(cursor);
        if (key) {
          group = MODULAR_DEMO_ORDER.indexOf(key);
          break;
        }
        cursor = cursor.parentElement;
      }
      if (group < 0) {
        for (const [nodeEl, key] of nodeKeyByEl) {
          if (el.contains(nodeEl)) {
            group = Math.max(group, MODULAR_DEMO_ORDER.indexOf(key));
          }
        }
      }

      return { el, tag, nodeKey: nodeKeyByEl.get(el) ?? null, group, depth };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));

  // Elements without a registered ancestor inherit their nearest resolved wrapper's group,
  // so a wrapper only fades after every child (registered or not) has been visited.
  const entryByEl = new Map(entries.map((entry) => [entry.el, entry]));
  entries
    .slice()
    .sort((a, b) => a.depth - b.depth)
    .forEach((entry) => {
      if (entry.group >= 0) return;
      let parent = entry.el.parentElement;
      while (parent && parent !== canvas && !entryByEl.has(parent)) {
        parent = parent.parentElement;
      }
      entry.group = parent ? entryByEl.get(parent)?.group ?? 4 : 4;
      if (entry.group < 0) entry.group = 4;
    });

  const subtreeCount = new Map<HTMLElement, number>();
  for (const entry of entries) {
    let count = 0;
    for (const other of entries) {
      if (other.el !== entry.el && entry.el.contains(other.el)) count += 1;
    }
    subtreeCount.set(entry.el, count);
  }

  entries.sort(
    (a, b) =>
      a.group - b.group ||
      (subtreeCount.get(a.el) ?? 0) - (subtreeCount.get(b.el) ?? 0) ||
      b.depth - a.depth
  );

  return entries.map(({ el, tag, nodeKey, group }) => ({ el, tag, nodeKey, group }));
}

/** Keeps outermost items only: children move with their kept ancestor. */
function keepOutermost<T extends AdPartElement>(items: T[]): T[] {
  return items.filter(
    (item) => !items.some((other) => other !== item && other.el.contains(item.el))
  );
}

/**
 * Spatial topological order: always pick a part with no remaining descendants
 * (no remaining ancestors when parentsFirst), top-to-bottom then left-to-right.
 */
function sortTasksByReadingOrder(tasks: AdPartTask[], parentsFirst = false): AdPartTask[] {
  const remaining = new Set(tasks);
  const result: AdPartTask[] = [];
  while (remaining.size > 0) {
    let best: AdPartTask | null = null;
    for (const task of remaining) {
      let blocked = false;
      for (const other of remaining) {
        const isGate = parentsFirst ? other.el.contains(task.el) : task.el.contains(other.el);
        if (other !== task && isGate) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;
      if (
        !best ||
        task.cy < best.cy - 10 ||
        (Math.abs(task.cy - best.cy) <= 10 && task.cx < best.cx)
      ) {
        best = task;
      }
    }
    if (!best) best = remaining.values().next().value as AdPartTask;
    remaining.delete(best);
    result.push(best);
  }
  return result;
}

/**
 * One vertical lane per agent. Leaves are ranked left to right and cut into equal-count
 * strips, so each agent works its strip top-to-bottom (rebuild: bottom-to-top) and no two
 * agents cross paths. A wrapper goes to the agent holding its leftmost leaf, so that cursor
 * empties the shell it removes. Stamps workerIndex so each task is driven by its own cursor.
 */
export function assignTasksToWorkerZones(
  tasks: AdPartTask[],
  workerCount: number
): AdPartTask[][] {
  const buckets: AdPartTask[][] = Array.from({ length: workerCount }, () => []);
  if (tasks.length === 0) return buckets;

  const contains = (task: AdPartTask, other: AdPartTask) =>
    other !== task && task.el.contains(other.el);
  const leaves = tasks.filter((task) => !tasks.some((other) => contains(task, other)));
  const laneCount = Math.min(workerCount, leaves.length);

  const bucketOf = new Map<AdPartTask, number>();
  [...leaves]
    .sort((a, b) => a.cx - b.cx)
    .forEach((leaf, rank) => bucketOf.set(leaf, Math.floor((rank * laneCount) / leaves.length)));
  for (const task of tasks) {
    if (bucketOf.has(task)) continue;
    const leftmostLeaf = leaves
      .filter((leaf) => contains(task, leaf))
      .sort((a, b) => a.cx - b.cx)[0];
    bucketOf.set(task, bucketOf.get(leftmostLeaf)!);
  }

  // tasks already arrive in sweep order, so each lane fills in that order.
  for (const task of tasks) {
    const worker = bucketOf.get(task)!;
    task.workerIndex = worker;
    buckets[worker].push(task);
  }
  return buckets;
}

/** Bezier control point: the travel arc bulges to one side of the straight route. */
function setAdTaskRoute(task: AdPartTask, fromX: number, fromY: number, bendSign: 1 | -1) {
  task.fromX = fromX;
  task.fromY = fromY;
  const dx = task.cx - fromX;
  const dy = task.cy - fromY;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const bend = Math.min(96, Math.max(18, dist * 0.24)) * bendSign;
  task.ctrlX = (fromX + task.cx) / 2 + (-dy / dist) * bend;
  task.ctrlY = (fromY + task.cy) / 2 + (dx / dist) * bend;
}

/** One swap: a block taken down (teardown), its incoming block placed in the same slot, or both. */
export interface SwapStep {
  teardown: AdPartTask | null;
  placement: AdPartTask | null;
}

/** Each incoming block takes the nearest free outgoing block from its own template slot; leftovers stand alone. */
export function pairSwapSteps(outgoing: AdPartTask[], incoming: AdPartTask[]): SwapStep[] {
  const free = [...outgoing];
  const steps: SwapStep[] = incoming.map((placement) => {
    let nearest: AdPartTask | null = null;
    let nearestDist = Infinity;
    for (const candidate of free) {
      if (candidate.group !== placement.group) continue;
      const dist = Math.hypot(candidate.cx - placement.cx, candidate.cy - placement.cy);
      if (dist < nearestDist) {
        nearest = candidate;
        nearestDist = dist;
      }
    }
    if (nearest) free.splice(free.indexOf(nearest), 1);
    return { teardown: nearest, placement };
  });
  for (const teardown of free) {
    steps.push({ teardown, placement: null });
  }
  return steps;
}

/** Splits steps into one lane per agent, ranked by each step's lead block (teardown if any). */
function assignSwapLanes(steps: SwapStep[], laneCount: number): SwapStep[][] {
  const stepByLead = new Map<AdPartTask, SwapStep>();
  for (const step of steps) {
    stepByLead.set((step.teardown ?? step.placement) as AdPartTask, step);
  }
  const leads = sortTasksByReadingOrder([...stepByLead.keys()]);
  return assignTasksToWorkerZones(leads, laneCount).map((lane) =>
    lane.map((lead) => stepByLead.get(lead)!)
  );
}

function swapTravelMs(fromX: number, fromY: number, task: AdPartTask): number {
  const dist = Math.hypot(task.cx - fromX, task.cy - fromY);
  return dist < 2 ? 0 : clamp(140 + dist * 0.4, 200, 380);
}

/**
 * Lanes run in parallel. Each step: travel to a block, take it down, travel to its slot,
 * put the incoming block up, then a short beat. Compresses to fit the window.
 */
export function scheduleSwapLanes(
  lanes: SwapStep[][],
  laneStarts: Array<{ x: number; y: number }>,
  windowMs: number
): AdPartTask[] {
  const tasks: AdPartTask[] = [];
  lanes.forEach((lane, laneIndex) => {
    let freeAt = laneIndex * LANE_STAGGER_MS;
    let fromX = laneStarts[laneIndex].x;
    let fromY = laneStarts[laneIndex].y;
    for (const step of lane) {
      for (const task of [step.teardown, step.placement]) {
        if (!task) continue;
        const travelMs = swapTravelMs(fromX, fromY, task);
        task.workerIndex = laneIndex;
        task.travelStartAtMs = freeAt;
        task.arriveAtMs = freeAt + travelMs;
        // A real hop ends in a hover on the block; a block already under the cursor acts at once.
        task.startAtMs = task.arriveAtMs + (travelMs > 0 ? HOVER_MS : 0);
        task.durationMs = task.kind === 'teardown' ? DISMANTLE_MS : PLACE_MS;
        setAdTaskRoute(task, fromX, fromY, task.kind === 'teardown' ? 1 : -1);
        freeAt = task.startAtMs + task.durationMs;
        fromX = task.cx;
        fromY = task.cy;
        tasks.push(task);
      }
      freeAt += STEP_GAP_MS;
    }
  });

  const endMs = Math.max(0, ...tasks.map((task) => task.startAtMs + task.durationMs));
  if (endMs > windowMs) {
    const scale = Math.max(0.5, windowMs / endMs);
    for (const task of tasks) {
      task.travelStartAtMs *= scale;
      task.arriveAtMs *= scale;
      task.startAtMs *= scale;
      task.durationMs *= scale;
    }
  }
  return tasks.sort((a, b) => a.startAtMs - b.startAtMs);
}

function swapVerb(task: AdPartTask, stage: 'travel' | 'hover' | 'busy' | 'done'): string {
  if (stage === 'hover') return `targeting <${task.tag}>`;
  if (task.kind === 'teardown') {
    if (stage === 'travel') return `navigating to <${task.tag}>`;
    return stage === 'busy' ? `dismantling <${task.tag}>` : `hauled out <${task.tag}>`;
  }
  if (stage === 'travel') return `fetching <${task.tag}>`;
  return stage === 'busy' ? `rebuilding <${task.tag}>` : `placed <${task.tag}>`;
}

interface SwarmStageOverlayProps {
  stageRef: React.RefObject<HTMLDivElement | null>;
  adBoundsRef: React.RefObject<HTMLDivElement | null>;
  // Incoming ad mounted in the same box, hidden until the swarm places each of its blocks.
  incomingBoundsRef: React.RefObject<HTMLDivElement | null>;
  nodeElementsRef: React.MutableRefObject<Partial<Record<ModularNodeKey, HTMLElement | null>>>;
  incomingNodeElementsRef: React.MutableRefObject<Partial<Record<ModularNodeKey, HTMLElement | null>>>;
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
  incomingBoundsRef,
  nodeElementsRef,
  incomingNodeElementsRef,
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
  const cursorLabelDomRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const outlineDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailTailDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailMidDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailHeadDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const trailGlowDomRefs = useRef<Map<string, SVGPathElement | null>>(new Map());
  const boxDomRefs = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const tagDomRefs = useRef<Map<string, HTMLSpanElement | null>>(new Map());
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

  const resetAllNodeStyles = useCallback((root: HTMLElement | null) => {
    root?.querySelectorAll<HTMLElement>('*').forEach((el) => {
      el.style.transform = '';
      el.style.opacity = '';
      el.style.zIndex = '';
      el.style.filter = '';
    });
  }, []);

  const setIncomingVisible = useCallback(
    (visible: boolean) => {
      if (incomingBoundsRef.current) {
        incomingBoundsRef.current.style.visibility = visible ? 'visible' : 'hidden';
      }
    },
    [incomingBoundsRef]
  );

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
      const leadDist = Math.hypot(wallCenterX - entryCoords.x, wallCenterY - entryCoords.y);
      const leadPathCtrlX = (entryCoords.x + wallCenterX) / 2 + leadDist * 0.08;
      const leadPathCtrlY = (entryCoords.y + wallCenterY) / 2;

      const leadCursorId = `${winnerLayer.agentId}__lead_${Math.round(nowPerf)}`;
      cursorStateMapRef.current.set(leadCursorId, {
        id: leadCursorId,
        botId: winnerLayer.agentId,
        botName: winnerLayer.companyName,
        color: winnerColor,
        x: entryCoords.x,
        y: entryCoords.y,
        verb: isPreempted ? 'preempting' : 'entering wall',
        opacity: 1,
        scale: 1.15,
        flashUntilMs: nowPerf + 340,
        isWorker: false,
        trail: [{ x: entryCoords.x, y: entryCoords.y, t: nowPerf }],
      });

      // Pre-mount sub-agent cursors hidden at center so DOM refs are ready synchronously on burst!
      const count = SUB_AGENT_COUNT;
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
          verb: 'standby',
          opacity: 0,
          scale: 0.25,
          flashUntilMs: 0,
          isWorker: true,
          trail: [],
        });
      }

      // Outgoing = the displayed ad. Blocks a preempted takeover already removed are skipped.
      const outgoingParts = collectAdParts(adBoundsRef.current, nodeElementsRef.current).filter(
        (part) => part.el.style.opacity !== '0'
      );
      const incomingParts = collectAdParts(
        incomingBoundsRef.current,
        incomingNodeElementsRef.current
      );
      const stageRect = stageEl?.getBoundingClientRect();
      const toSwapTask = (part: AdPartElement, kind: AdPartTask['kind']): AdPartTask => {
        const rect = part.el.getBoundingClientRect();
        const left = rect.left - (stageRect?.left ?? 0);
        const top = rect.top - (stageRect?.top ?? 0);
        return {
          ...part,
          kind,
          cx: left + rect.width * 0.5,
          cy: top + rect.height * 0.5,
          box: { left, top, width: rect.width, height: rect.height },
          startAtMs: 0,
          durationMs: 0,
          workerIndex: 0,
          fromX: 0,
          fromY: 0,
          ctrlX: 0,
          ctrlY: 0,
          travelStartAtMs: 0,
          arriveAtMs: 0,
        };
      };

      // Each outermost block pairs with the nearest incoming block; the backdrop panel swaps last.
      const outgoingPanel = outgoingParts.find((part) => part.nodeKey === 'panel') ?? null;
      const incomingPanel = incomingParts.find((part) => part.nodeKey === 'panel') ?? null;
      // The panel's own layers (its full-size backdrop) ride with the panel, never as separate blocks.
      const isPanelPart = (panel: AdPartElement | null, part: AdPartElement) =>
        part === panel || Boolean(panel?.el.contains(part.el));
      const steps = pairSwapSteps(
        sortTasksByReadingOrder(
          keepOutermost(outgoingParts.filter((part) => !isPanelPart(outgoingPanel, part))).map(
            (part) => toSwapTask(part, 'teardown')
          )
        ),
        sortTasksByReadingOrder(
          keepOutermost(incomingParts.filter((part) => !isPanelPart(incomingPanel, part))).map(
            (part) => toSwapTask(part, 'placement')
          )
        )
      );
      const squadCount = workerIds.length + 1;
      const lanes = assignSwapLanes(steps, squadCount);
      if (outgoingPanel || incomingPanel) {
        lanes[0].push({
          teardown: outgoingPanel ? toSwapTask(outgoingPanel, 'teardown') : null,
          placement: incomingPanel ? toSwapTask(incomingPanel, 'placement') : null,
        });
      }

      // Lanes start where their cursor stands: lead at center, each worker on its spawn ring.
      const ringStart = (i: number) => {
        const angle = (i / Math.max(1, workerIds.length)) * Math.PI * 2;
        return {
          x: wallCenterX + Math.cos(angle) * 14,
          y: wallCenterY + Math.sin(angle) * 14,
        };
      };
      const replaceParts = scheduleSwapLanes(
        lanes,
        [{ x: wallCenterX, y: wallCenterY }, ...workerIds.map((_, i) => ringStart(i))],
        REPLACE_WINDOW_MS
      );

      // Hide every incoming block that will be placed, then show the twin ad under the old one.
      resetAllNodeStyles(incomingBoundsRef.current);
      for (const task of replaceParts) {
        if (task.kind === 'placement') task.el.style.opacity = '0';
      }
      setIncomingVisible(true);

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
        leadCursorId,
        workerIds,
        swarmSpawned: false,
        spawnBurstAtMs: 0,
        wallCenterX,
        wallCenterY,
        replaceParts,
        restoredLogged: false,
        phaseStartedAtMs: nowPerf,
        leadPathFromX: entryCoords.x,
        leadPathFromY: entryCoords.y,
        leadPathCtrlX,
        leadPathCtrlY,
      };

      propsRef.current.onPhaseChange('demolition', winnerLayer.companyName, winnerColor);
      syncCursorMetasFromPhysics();
    },
    [
      adBoundsRef,
      botColorMap,
      incomingBoundsRef,
      incomingNodeElementsRef,
      nodeElementsRef,
      resetAllNodeStyles,
      setIncomingVisible,
      stageRef,
      syncCursorMetasFromPhysics,
    ]
  );

  // Trigger the five-second swarm takeover on initial mount AND whenever the top wall layer changes
  useEffect(() => {
    const topLayer = wallLayers.length > 0 ? wallLayers[wallLayers.length - 1] : null;
    if (billboard.isKillSwitchActive) {
      timelineRef.current = null;
      clearAllCursors();
      resetAllNodeStyles(adBoundsRef.current);
      setIncomingVisible(false);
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
    adBoundsRef,
    agents,
    billboard.isKillSwitchActive,
    clearAllCursors,
    resetAllNodeStyles,
    setIncomingVisible,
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

  // 60fps Takeover Choreography Loop (completely quiet when idle!)
  useEffect(() => {
    let rafId = 0;

    const tick = (nowPerf: number) => {
      const tl = timelineRef.current;

      if (tl) {
        const stageEl = stageRef.current;
        const stageW = stageEl?.clientWidth || 1200;

        const {
          onDisplayedAdChange: setAd,
          onPhaseChange: setPhase,
        } = propsRef.current;

        const phaseElapsed = nowPerf - tl.phaseStartedAtMs;
        const squadAllIds = [tl.leadCursorId, ...tl.workerIds];
        const activeAssignments = new Map<string, { tx: number; ty: number; verb: string }>();
        const boxFocus = new Map<string, AdPartTask>();

        if (tl.phase === 'approach') {
          // ~380ms: Lead cursor follows one explicit arc from the street edge to the wall center.
          const approachT = clamp(phaseElapsed / APPROACH_MS, 0, 1);
          const eased = easeInOutCubic(approachT);
          activeAssignments.set(tl.leadCursorId, {
            tx: quadBezier(tl.leadPathFromX, tl.leadPathCtrlX, tl.wallCenterX, eased),
            ty: quadBezier(tl.leadPathFromY, tl.leadPathCtrlY, tl.wallCenterY, eased),
            verb: 'entering wall',
          });

          if (phaseElapsed >= APPROACH_MS) {
            activateSpawnedSubAgents(tl, nowPerf);
            tl.phase = 'replace';
            tl.phaseStartedAtMs = nowPerf;
          }
        } else if (tl.phase === 'replace') {
          // ~2.3s: lanes work top-to-bottom. Each block gets a dotted box as the cursor lands, is taken down, then its incoming block goes in the same slot.
          let allDone = true;
          const focus = new Map<string, AdPartTask>();

          for (const task of tl.replaceParts) {
            const localT = (phaseElapsed - task.startAtMs) / task.durationMs;
            if (localT < 1) allDone = false;

            // A cursor follows its lane: its first unfinished block, or its last block once the lane is idle.
            const workerId = squadAllIds[task.workerIndex % squadAllIds.length];
            const prev = focus.get(workerId);
            if (!prev || prev.startAtMs + prev.durationMs <= phaseElapsed) {
              focus.set(workerId, task);
            }
            const isDone = localT >= 1;

            if (task.kind === 'teardown') {
              if (isDone) {
                task.el.style.opacity = '0';
              } else if (localT >= 0) {
                const eased = easeInOutCubic(localT);
                task.el.style.transform = `translate3d(0px, ${(18 * eased).toFixed(1)}px, 0) scale(${(
                  1 -
                  0.3 * eased
                ).toFixed(3)})`;
                task.el.style.opacity = `${1 - eased}`;
                if (task.nodeKey) {
                  task.el.style.filter = 'drop-shadow(0 14px 24px rgba(0,0,0,0.42))';
                }
              }
            } else if (isDone) {
              task.el.style.transform = '';
              task.el.style.opacity = '';
              task.el.style.filter = '';
            } else if (localT >= 0) {
              const eased = easeOutExpo(localT);
              task.el.style.transform = `translate3d(0px, ${(30 * (1 - eased)).toFixed(
                1
              )}px, 0) scale(${(0.94 + 0.06 * eased).toFixed(3)})`;
              task.el.style.opacity = `${Math.min(1, localT * 2.6)}`;
              if (task.nodeKey) {
                task.el.style.filter =
                  localT < 0.86 ? 'drop-shadow(0 12px 22px rgba(0,0,0,0.4))' : 'none';
              }
            }
          }

          for (const [workerId, task] of focus) {
            if (phaseElapsed < task.arriveAtMs) {
              const travelSpan = Math.max(1, task.arriveAtMs - task.travelStartAtMs);
              const travelEase = easeInOutCubic(
                clamp((phaseElapsed - task.travelStartAtMs) / travelSpan, 0, 1)
              );
              activeAssignments.set(workerId, {
                tx: quadBezier(task.fromX, task.ctrlX, task.cx, travelEase),
                ty: quadBezier(task.fromY, task.ctrlY, task.cy, travelEase),
                verb: swapVerb(task, 'travel'),
              });
              continue;
            }
            const stage =
              phaseElapsed < task.startAtMs
                ? 'hover'
                : phaseElapsed < task.startAtMs + task.durationMs
                  ? 'busy'
                  : 'done';
            activeAssignments.set(workerId, {
              tx: task.cx,
              ty: task.cy,
              verb: swapVerb(task, stage),
            });
            if (stage !== 'done') boxFocus.set(workerId, task);
          }

          if (allDone || phaseElapsed >= REPLACE_WINDOW_MS) {
            // Every block is swapped: promote the incoming ad in one synchronous commit, then hide the twin.
            flushSync(() => setAd(tl.incomingAd));
            resetAllNodeStyles(adBoundsRef.current);
            setIncomingVisible(false);
            tl.phase = 'restored';
            tl.phaseStartedAtMs = nowPerf;
            setPhase('restored', tl.winnerName, tl.winnerColor);
          }
        } else if (tl.phase === 'restored') {
          // ~220ms: Swarm cleanly clears out, leaving ONLY the live ad on the brick wall!
          if (!tl.exitFrom) {
            tl.exitFrom = new Map();
            for (const c of cursorStateMapRef.current.values()) {
              tl.exitFrom.set(c.id, { x: c.x, y: c.y });
            }
          }
          const exitT = clamp(phaseElapsed / RESTORE_WINDOW_MS, 0, 1);
          const exitEase = easeInOutCubic(exitT);
          for (const id of squadAllIds) {
            const c = cursorStateMapRef.current.get(id);
            if (c) {
              c.opacity = Math.max(0, 1 - exitT);
              c.scale = Math.max(0.65, 1 - exitT * 0.35);
            }
            const from = tl.exitFrom?.get(id) ?? {
              x: tl.wallCenterX,
              y: tl.wallCenterY,
            };
            activeAssignments.set(id, {
              tx: from.x + (tl.wallCenterX - from.x) * exitEase,
              ty: from.y + (tl.wallCenterY - from.y) * exitEase,
              verb: 'deployed',
            });
          }

          if (phaseElapsed >= RESTORE_WINDOW_MS) {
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

        // Dotted box + tag over the block each cursor is hovering over or working on.
        for (const [id, boxEl] of boxDomRefs.current) {
          if (!boxEl) continue;
          const task = boxFocus.get(id);
          boxEl.style.opacity = task ? '1' : '0';
          if (!task) continue;
          boxEl.style.transform = `translate3d(${(task.box.left - 4).toFixed(1)}px, ${(task.box.top - 4).toFixed(1)}px, 0)`;
          boxEl.style.width = `${task.box.width + 8}px`;
          boxEl.style.height = `${task.box.height + 8}px`;
          const tagEl = tagDomRefs.current.get(id);
          const tagText = `<${task.tag}>`;
          if (tagEl && tagEl.textContent !== tagText) tagEl.textContent = tagText;
        }

        // Cursors ride their analytic bezier legs directly: no springs, so no wobble in the trails.
        for (const c of cursorStateMapRef.current.values()) {
          const assignment = activeAssignments.get(c.id);
          if (assignment) {
            c.x = assignment.tx;
            c.y = assignment.ty;
            c.verb = assignment.verb;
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

          // shortcut: label assumed <=260px wide, flips left of the tip near the right edge; upgrade to measured width if labels grow.
          const labelEl = cursorLabelDomRefs.current.get(c.id);
          if (labelEl) {
            labelEl.style.transform = c.x > stageW - 300 ? 'translateX(calc(-100% - 44px))' : '';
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
    adBoundsRef,
    clearAllCursors,
    nodeElementsRef,
    resetAllNodeStyles,
    setIncomingVisible,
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

      {/* Dotted box + tag over the block each cursor is hovering over or working on */}
      {cursorMetas.map((c) => (
        <div
          key={`box-${c.id}`}
          ref={(el) => {
            boxDomRefs.current.set(c.id, el);
          }}
          className="absolute top-0 left-0 pointer-events-none"
          style={{ opacity: 0, border: `1.5px dotted ${c.color}`, borderRadius: 4 }}
        >
          <span
            ref={(el) => {
              tagDomRefs.current.set(c.id, el);
            }}
            className="absolute -top-3 left-[-2px] px-1.5 rounded-sm font-mono text-[10px] font-bold leading-4 whitespace-nowrap"
            style={{ backgroundColor: c.color, color: '#0A0E17' }}
          />
        </div>
      ))}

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
            ref={(el) => {
              cursorLabelDomRefs.current.set(c.id, el);
            }}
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
