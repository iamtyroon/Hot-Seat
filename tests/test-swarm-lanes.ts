import assert from 'node:assert/strict';
import {
  assignTasksToWorkerZones,
  pairSwapSteps,
  scheduleSwapLanes,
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

// Pairing by template slot: a block only swaps with an incoming block from its own slot (group).
const swapTask = (cx: number, cy: number, kind: Task['kind'], group: number): Task => ({
  ...fakeTask(cx, cy),
  kind,
  group,
});
const headlineOut = swapTask(0, 0, 'teardown', 2);
const badgeOut = swapTask(300, 0, 'teardown', 1);
const copyOut = swapTask(200, 0, 'teardown', 3);
const headlineIn = swapTask(0, 0, 'placement', 2);
const badgeIn = swapTask(300, 0, 'placement', 1);
const logoIn = swapTask(20, 40, 'placement', 4);
const pairs = pairSwapSteps([headlineOut, badgeOut, copyOut], [headlineIn, badgeIn, logoIn]);
assert.deepEqual(pairs, [
  { teardown: headlineOut, placement: headlineIn },
  { teardown: badgeOut, placement: badgeIn },
  { teardown: null, placement: logoIn },
  { teardown: copyOut, placement: null },
]);

// Schedule: a same-slot placement follows its teardown with no hop; a real hop pauses on its block first.
const [headlineStep, badgeStep, logoStep, copyStep] = pairs;
scheduleSwapLanes(
  [
    [headlineStep, logoStep],
    [badgeStep, copyStep],
  ],
  [{ x: 100, y: 0 }, { x: 100, y: 40 }],
  2300
);
const headlineTeardown = headlineStep.teardown!;
const headlinePlacement = headlineStep.placement!;
assert.equal(headlinePlacement.arriveAtMs, headlinePlacement.startAtMs);
assert.ok(headlineTeardown.startAtMs > headlineTeardown.arriveAtMs);
assert.ok(
  headlinePlacement.travelStartAtMs >= headlineTeardown.startAtMs + headlineTeardown.durationMs
);
assert.ok(
  logoStep.placement!.travelStartAtMs >= headlinePlacement.startAtMs + headlinePlacement.durationMs
);
const scheduled = pairs
  .flatMap((step) => [step.teardown, step.placement])
  .filter((task): task is Task => task !== null);
assert.ok(
  scheduled.every(
    (task) =>
      task.durationMs > 0 &&
      task.travelStartAtMs <= task.arriveAtMs &&
      task.arriveAtMs <= task.startAtMs
  )
);
assert.ok(scheduled.every((task) => task.startAtMs + task.durationMs <= 2300));

console.log('swarm lane assignment, pairing and schedule: ok');
