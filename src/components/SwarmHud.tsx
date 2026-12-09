import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Terminal, Activity } from 'lucide-react';
import { AgentRecord, BillboardState, PricePoint } from '../types';
import {
  SwarmLogLine,
  SwarmTakeoverPhase,
  assignBotNeonColor,
} from './swarmTypes';

interface TopFloatingStatusPillProps {
  activeBotCount: number;
  billboard: BillboardState;
  phase: SwarmTakeoverPhase;
  activeTakeoverBotName: string | null;
  activeTakeoverBotColor: string | null;
  holderColor: string | null;
  remainingMs: number;
}

function formatHoldClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
}

export const TopFloatingStatusPill: React.FC<TopFloatingStatusPillProps> = ({
  activeBotCount,
}) => {
  return (
    <div className="pointer-events-none flex justify-center w-full z-50 px-2">
      <div
        className="pointer-events-auto inline-flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-3 sm:px-4 py-1.5 rounded-full border border-white/15 shadow-[0_12px_32px_rgba(0,0,0,0.48)]"
        style={{
          backgroundColor: 'rgba(10, 14, 23, 0.88)',
          backdropFilter: 'blur(12px)',
          WebkitBackdropFilter: 'blur(12px)',
        }}
      >
        <span className="font-mono text-[10px] sm:text-[11px] font-semibold tracking-[0.08em] text-slate-300 uppercase tabular-nums">
          AUTONOMOUS MODE • {activeBotCount} BOTS • HOTSEAT.WALL
        </span>
      </div>
    </div>
  );
};

interface SwarmCtrlPanelProps {
  agents: AgentRecord[];
  billboard: BillboardState;
  priceHistory: PricePoint[];
  botVerbs: Record<string, string>;
  logs: SwarmLogLine[];
  remainingMs: number;
  phase: SwarmTakeoverPhase;
  onTriggerBlitz?: () => void;
  isBusy?: boolean;
}

export const SwarmCtrlPanel: React.FC<SwarmCtrlPanelProps> = ({
  agents,
  billboard,
  priceHistory,
  botVerbs,
  logs,
  remainingMs,
  phase,
  onTriggerBlitz,
  isBusy = false,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return window.innerWidth < 768;
    }
    return false;
  });

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 640) {
        setCollapsed(true);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const activeBots = agents.filter((a) => a.isActive && a.moderationStatus === 'approved');

  const sparklinePath = useMemo(() => {
    const pts = priceHistory.slice(-24);
    if (pts.length < 2) {
      return { line: 'M 2,18 L 138,18', area: 'M 2,18 L 138,18 L 138,24 L 2,24 Z' };
    }
    const vals = pts.map((p) => p.takeoverRateCentsPerMin || p.rateCentsPerMin || 20);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = Math.max(4, max - min);
    const width = 136;
    const height = 22;

    const coords = vals.map((v, i) => {
      const x = 2 + (i / (vals.length - 1)) * width;
      const y = 2 + (1 - (v - min) / span) * (height - 4);
      return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) };
    });

    const line = coords.map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x},${c.y}`).join(' ');
    const area = `${line} L ${coords[coords.length - 1].x},24 L ${coords[0].x},24 Z`;
    return { line, area };
  }, [priceHistory]);

  const wallPricePerMin = (billboard.nextTakeoverRateCentsPerMin / 100).toFixed(2);
  const holdClock = billboard.currentHolderAgentId ? formatHoldClock(remainingMs) : '00:00';

  return (
    <aside
      aria-label="Swarm Control Telemetry"
      className="pointer-events-auto z-50 w-[290px] sm:w-[326px] max-w-[calc(100vw-1.5rem)] rounded-xl border border-white/15 shadow-[0_18px_48px_rgba(0,0,0,0.62)] text-slate-100 overflow-hidden transition-all duration-200"
      style={{
        backgroundColor: 'rgba(10, 14, 23, 0.90)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
      }}
    >
      {/* Header Bar */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-white/10">
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="flex items-center gap-2 text-left cursor-pointer focus:outline-none"
        >
          <span className="font-mono text-[11px] font-black tracking-[0.1em] text-white">
            SWARM//CTRL
          </span>
          <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold text-[#10B981]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
            <span>LIVE</span>
          </span>
          <span className="font-mono text-[10px] text-slate-400 tabular-nums">
            {activeBots.length}/{agents.length}
          </span>
        </button>

        <div className="flex items-center gap-1.5">
          {onTriggerBlitz && !collapsed && (
            <button
              type="button"
              disabled={isBusy}
              onClick={onTriggerBlitz}
              className="px-2 py-0.5 rounded bg-[#00F0FF]/15 hover:bg-[#00F0FF]/25 border border-[#00F0FF]/45 font-mono text-[10px] font-bold text-[#00F0FF] uppercase cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              title="Dispatch rival bot takeover"
            >
              Snipe
            </button>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            aria-label={collapsed ? 'Expand telemetry panel' : 'Collapse telemetry panel'}
            className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
          >
            {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2.5">
          {/* KPI Strip + Live Cyan Sparkline */}
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-white/[0.03] border border-white/10 p-2">
            <div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                TAKEOVERS
              </div>
              <div className="font-mono text-sm font-black text-white tabular-nums">
                {billboard.totalTakeoversCount}
              </div>
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                WALL PRICE
              </div>
              <div className="font-mono text-sm font-black text-[#00F0FF] tabular-nums">
                ${wallPricePerMin}/m
              </div>
            </div>
            <div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                HOLD TIME
              </div>
              <div className="font-mono text-sm font-black text-[#10B981] tabular-nums">
                {holdClock}
              </div>
            </div>

            <div className="col-span-3 pt-1 flex items-center gap-2 border-t border-white/10">
              <Activity className="w-3 h-3 text-[#00F0FF] shrink-0" />
              <svg viewBox="0 0 140 24" className="w-full h-5 overflow-visible">
                <defs>
                  <linearGradient id="swarmSparkFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#00F0FF" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#00F0FF" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <path d={sparklinePath.area} fill="url(#swarmSparkFill)" />
                <path
                  d={sparklinePath.line}
                  fill="none"
                  stroke="#00F0FF"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="font-mono text-[9px] text-slate-400 uppercase shrink-0">
                {phase === 'idle' ? '10m DECAY' : phase.replace('_', ' ')}
              </span>
            </div>
          </div>

          {/* Live Bot Roster */}
          <div className="space-y-1">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-slate-400 px-0.5">
              <span>AGENT ROSTER</span>
              <span>STATE / ACTION</span>
            </div>
            <div className="max-h-[108px] overflow-y-auto space-y-1 pr-1">
              {agents.map((agent, idx) => {
                const neon = assignBotNeonColor(agent, idx);
                const isHolder = billboard.currentHolderAgentId === agent.id;
                const verb =
                  botVerbs[agent.id] ||
                  (isHolder ? `holding • ${holdClock}` : 'evaluating');
                const entryRate =
                  (agent.compiledStrategy.entryMaxMultiple || 2) * 20;
                const isArmed =
                  !isHolder &&
                  agent.balanceCents >= billboard.nextTakeoverBlockCostCents &&
                  billboard.nextTakeoverRateCentsPerMin <= entryRate;

                return (
                  <div
                    key={agent.id}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-white/[0.03] border border-white/[0.06] text-[10px] font-mono"
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{
                          backgroundColor: neon,
                          boxShadow: `0 0 6px ${neon}`,
                        }}
                      />
                      <span className="font-bold text-white truncate">
                        {agent.companyName}
                      </span>
                      {isHolder ? (
                        <span className="text-[9px] font-bold text-[#10B981] shrink-0">
                          HOLD
                        </span>
                      ) : isArmed ? (
                        <span className="text-[9px] font-bold text-[#F59E0B] shrink-0">
                          ARMED
                        </span>
                      ) : null}
                    </div>
                    <span className="text-slate-400 truncate max-w-[130px] text-right tabular-nums">
                      {verb}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* High-Speed Scrolling Event Terminal */}
          <div className="rounded-lg bg-[#05080F] border border-white/10 p-2 space-y-1">
            <div className="flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Terminal className="w-3 h-3 text-[#00F0FF]" />
                <span>SWARM TELEMETRY STREAM</span>
              </span>
              <span className="tabular-nums">{logs.length} EVT</span>
            </div>
            <div className="max-h-[96px] overflow-y-auto space-y-0.5 font-mono text-[10px] leading-tight pr-1">
              {logs.slice(0, 14).map((line) => (
                <div key={line.id} className="flex items-start gap-1.5">
                  <span
                    className="font-bold shrink-0"
                    style={{ color: line.color }}
                  >
                    {line.botName}:
                  </span>
                  <span
                    className={
                      line.kind === 'preempt'
                        ? 'text-[#FF2E93]'
                        : line.kind === 'clear'
                        ? 'text-[#F59E0B]'
                        : line.kind === 'rebuild'
                        ? 'text-[#10B981]'
                        : line.kind === 'refund'
                        ? 'text-[#A855F7]'
                        : 'text-slate-300'
                    }
                  >
                    {line.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};
