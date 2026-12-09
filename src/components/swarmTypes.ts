import { AdTemplateId, AgentRecord } from '../types';

export const SWARM_NEON_PALETTE = [
  '#00F0FF', // Electric Cyan
  '#FF2E93', // Neon Magenta
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#A855F7', // Electric Purple
  '#FF5A36', // Coral
] as const;

export type SwarmTakeoverPhase =
  | 'idle'
  | 'demolition'
  | 'bare_wall'
  | 'reassembly'
  | 'restored';

export type ModularNodeKey =
  | 'panel'
  | 'accent-tl'
  | 'accent-br'
  | 'highlight-bar'
  | 'logo'
  | 'badge'
  | 'headline'
  | 'copy'
  | 'cta';

export const MODULAR_NODE_KEYS: ModularNodeKey[] = [
  'panel',
  'accent-tl',
  'accent-br',
  'highlight-bar',
  'logo',
  'badge',
  'headline',
  'copy',
  'cta',
];

export const MODULAR_NODE_LABELS: Record<ModularNodeKey, { tag: string; desc: string }> = {
  panel: { tag: '<div>', desc: 'backdrop panel' },
  'accent-tl': { tag: '<span>', desc: 'corner frame' },
  'accent-br': { tag: '<span>', desc: 'accent tag' },
  'highlight-bar': { tag: '<span>', desc: 'stripe bar' },
  logo: { tag: '<img>', desc: 'brand logo' },
  badge: { tag: '<span>', desc: 'promo pill' },
  headline: { tag: '<h1>', desc: 'headline' },
  copy: { tag: '<p>', desc: 'subcopy' },
  cta: { tag: '<a>', desc: 'CTA link' },
};

export interface ModularAdPayload {
  id: string;
  agentId: string;
  companyName: string;
  headline: string;
  copy: string;
  url: string;
  logoDataUrl?: string;
  templateId: AdTemplateId;
  sprayColor: string;
  textColor: string;
  accentColor: string;
  personality?: string;
  rateCentsPerMin?: number;
  displacedByCompany?: string | null;
}

export interface SwarmLogLine {
  id: string;
  timestampMs: number;
  botName: string;
  color: string;
  text: string;
  kind: 'rule' | 'haul' | 'clear' | 'rebuild' | 'refund' | 'info' | 'preempt';
}

export interface CursorRenderState {
  id: string;
  botId: string;
  botName: string;
  color: string;
  x: number;
  y: number;
  verb: string;
  isWorker: boolean;
  isHolding: boolean;
  flashOutline: boolean;
  opacity: number;
  scale: number;
  trail: Array<{ x: number; y: number; t: number }>;
  isHaulingTrail: boolean;
}

export interface SpeechBubbleState {
  id: string;
  botName: string;
  color: string;
  text: string;
  x: number;
  y: number;
  opacity: number;
}

/**
 * Assigns a distinct high-saturation neon accent color to each active agent.
 * Honors explicit neon colors when already vivid, otherwise maps deterministically.
 */
export function assignBotNeonColor(agent: Pick<AgentRecord, 'id' | 'sprayColor'>, index: number): string {
  const normalized = (agent.sprayColor || '').toUpperCase();
  if ((SWARM_NEON_PALETTE as readonly string[]).includes(normalized)) {
    return normalized;
  }
  let hash = 0;
  for (let i = 0; i < agent.id.length; i++) {
    hash = (hash * 31 + agent.id.charCodeAt(i)) >>> 0;
  }
  return SWARM_NEON_PALETTE[(index >= 0 ? index : hash) % SWARM_NEON_PALETTE.length];
}
