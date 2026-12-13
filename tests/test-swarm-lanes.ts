import assert from 'node:assert/strict';
import {
  assignTasksToWorkerZones,
  laneDock,
  scheduleTeardownRebuild,
} from '../src/components/SwarmStageOverlay';

type Task = Parameters<typeof assignTasksToWorkerZones>[0][number];

// Stand-in for an ad part: `contains` sees every descendant, like the DOM does.
function fakeTask(cx: number, cy: number, children: Task[] = []): Task {
  const descendants = new Set<unknown>();
  for (const child of children) {
    descendants.add(child.el);
    for (const node of (child.el as unknown as { descendants: Set<unknown> }).descendants) {
      descendants.add(node);
    }
  }
  return {
    el: { descendants, contains: (node: unknown) => descendants.has(node) },
    cx,
    cy,
  } as unknown as Task;
}

// Twelve leaves in four rows: six agents should each get two columns, worked top-to-bottom.
const leaves = Array.from({ length: 12 }, (_, i) => fakeTask(i * 10, (i % 4) * 50));
const readingOrder = [...leaves].sort((a, b) => a.cy - b.cy || a.cx - b.cx);
const lanes = assignTasksToWorkerZones(readingOrder, 6);

assert.equal(lanes.reduce((n, lane) => n + lane.length, 0), 12);
leaves.forEach((leaf, i) => assert.equal(leaf.workerIndex, Math.floor(i / 2)));
lanes.forEach((lane) => assert.deepEqual(lane, readingOrder.filter((t) => lane.includes(t))));

// A wrapper spanning two lanes goes to the lane of its leftmost leaf.
const left = fakeTask(0, 0);
const right = fakeTask(110, 0);
const shell = fakeTask(55, 0, [left, right]);
const shellLanes = assignTasksToWorkerZones([left, right, shell], 6);
assert.equal(shell.workerIndex, 0);
assert.deepEqual(shellLanes[0], [left, shell]);
assert.deepEqual(shellLanes[1], [right]);

// Two-pass schedule: every block is hauled off before any incoming block is dragged in.
const swapTask = (cx: number, cy: number, kind: Task['kind']): Task =>
  ({ ...fakeTask(cx, cy), kind, box: { left: cx - 20, top: cy - 10, width: 40, height: 20 } }) as Task;
const adBox = { left: 100, top: 100, width: 600, height: 300 };
const teardowns = [
  [swapTask(150, 150, 'teardown'), swapTask(160, 300, 'teardown')],
  [swapTask(400, 150, 'teardown')],
  [swapTask(650, 200, 'teardown'), swapTask(640, 350, 'teardown')],
];
const placements = [
  [swapTask(150, 160, 'placement')],
  [swapTask(400, 160, 'placement'), swapTask(420, 320, 'placement')],
  [swapTask(650, 210, 'placement')],
];
const scheduled = scheduleTeardownRebuild(
  teardowns,
  placements,
  [{ x: 400, y: 250 }, { x: 414, y: 250 }, { x: 386, y: 250 }],
  (task, lane) => laneDock(task, lane, 3, adBox, 1000),
  4600
);
const end = (t: Task) => t.startAtMs + t.durationMs;
const lastTeardownEnd = Math.max(...teardowns.flat().map(end));
const firstPlacementStart = Math.min(...placements.flat().map((t) => t.travelStartAtMs));
assert.equal(scheduled.length, 9);
assert.ok(firstPlacementStart > lastTeardownEnd, 'wall is bare before rebuild starts');
assert.ok(
  scheduled.every(
    (t) => t.durationMs > 0 && t.travelStartAtMs <= t.arriveAtMs && t.arriveAtMs <= t.startAtMs && end(t) <= 4600
  )
);
// Teardown grabs at the slot and drops at the lane's dock; placement is the reverse.
for (const t of teardowns[0]) {
  assert.deepEqual([t.grabX, t.grabY], [t.cx, t.cy]);
  assert.ok(t.dropX < adBox.left, 'left lane hauls out to the left of the ad');
}
assert.ok(teardowns[1][0].dropY < adBox.top, 'middle lane hauls out above the ad');
assert.ok(teardowns[2][0].dropX > adBox.left + adBox.width, 'right lane hauls out to the right');
for (const t of placements.flat()) assert.deepEqual([t.dropX, t.dropY], [t.cx, t.cy]);
// Each carry leg starts where the cursor dropped its previous block.
const [a, b] = teardowns[0];
assert.deepEqual([b.fromX, b.fromY], [a.dropX, a.dropY]);

// The backdrop panel goes to the lane that frees up first, and still leaves before the rebuild.
const busy = [swapTask(150, 150, 'teardown'), swapTask(150, 250, 'teardown')];
const idle = swapTask(650, 150, 'teardown');
const panel = swapTask(400, 250, 'teardown');
const incoming = swapTask(400, 250, 'placement');
scheduleTeardownRebuild(
  [busy, [], [idle]],
  [[incoming], [], []],
  [{ x: 400, y: 250 }, { x: 414, y: 250 }, { x: 386, y: 250 }],
  (task, lane) => laneDock(task, lane, 3, adBox, 1000),
  4600,
  panel
);
assert.equal(panel.workerIndex, 1, 'idle middle lane hauls the panel');
assert.ok(incoming.travelStartAtMs > end(panel));

console.log('swarm lane assignment and teardown/rebuild schedule: ok');
