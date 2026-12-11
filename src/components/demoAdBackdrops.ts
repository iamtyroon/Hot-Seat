// Demo bidders (seeded in server.ts as `bot-<brand id>`) get a generated pattern behind their ad panel.
// Pattern follows the brand's sector; colour is the brand's spray colour.
type DemoBackdropType = 'rings' | 'columns' | 'grid' | 'arcs' | 'waves' | 'rays' | 'stripes' | 'tiles';

interface DemoBackdrop {
  image: string;
  size?: string;
}

const DEMO_BACKDROP_TYPE: Readonly<Record<string, DemoBackdropType>> = {
  'bot-safaricom': 'rings',
  'bot-telkom': 'rings',
  'bot-equity': 'columns',
  'bot-co-operative': 'columns',
  'bot-absa': 'columns',
  'bot-kcb': 'grid',
  'bot-ncba': 'grid',
  'bot-i-m': 'grid',
  'bot-britam': 'arcs',
  'bot-cic': 'arcs',
  'bot-kenya-airways': 'arcs',
  'bot-brookside': 'waves',
  'bot-java-house': 'waves',
  'bot-kplc': 'rays',
  'bot-eveready': 'rays',
  'bot-ketepa': 'stripes',
  'bot-nation': 'stripes',
  'bot-naivas': 'tiles',
  'bot-bamburi': 'tiles',
  'bot-faulu': 'tiles',
};

const tint = (color: string, pct: number): string =>
  `color-mix(in srgb, ${color} ${pct}%, transparent)`;

const waveTile = (color: string): string => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="24">' +
    `<path d="M0 12 Q30 0 60 12 T120 12" fill="none" stroke="${color}" stroke-width="2" stroke-opacity="0.45"/>` +
    '</svg>';
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
};

const DESIGNS: Record<DemoBackdropType, (color: string) => DemoBackdrop> = {
  rings: (c) => ({
    image: `repeating-radial-gradient(circle at 100% 0%, ${tint(c, 40)} 0 2px, transparent 2px 28px)`,
  }),
  columns: (c) => ({
    image: `repeating-linear-gradient(90deg, ${tint(c, 40)} 0 3px, transparent 3px 56px)`,
  }),
  grid: (c) => ({
    image: `linear-gradient(${tint(c, 35)} 1px, transparent 1px), linear-gradient(90deg, ${tint(c, 35)} 1px, transparent 1px)`,
    size: '40px 40px',
  }),
  arcs: (c) => ({
    image: `repeating-radial-gradient(circle at 50% 120%, ${tint(c, 40)} 0 2px, transparent 2px 34px)`,
  }),
  waves: (c) => ({ image: waveTile(c), size: '120px 24px' }),
  rays: (c) => ({
    image: `repeating-conic-gradient(from 0deg at 50% 115%, ${tint(c, 30)} 0deg 3deg, transparent 3deg 18deg)`,
  }),
  stripes: (c) => ({
    image: `repeating-linear-gradient(-30deg, ${tint(c, 35)} 0 8px, transparent 8px 28px)`,
  }),
  tiles: (c) => ({
    image: `radial-gradient(circle, ${tint(c, 45)} 1.5px, transparent 2px)`,
    size: '16px 16px',
  }),
};

export function getDemoAdBackdrop(agentId: string, color: string): DemoBackdrop | undefined {
  // Own-property check: a plain lookup would match Object.prototype keys such as 'constructor'.
  if (!Object.prototype.hasOwnProperty.call(DEMO_BACKDROP_TYPE, agentId)) return undefined;
  return DESIGNS[DEMO_BACKDROP_TYPE[agentId]](color);
}
