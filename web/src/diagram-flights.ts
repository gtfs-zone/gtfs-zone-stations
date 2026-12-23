/**
 * Stairs that rise from one plate to another, as spots in the station. Which
 * stairs do is decided in `plate-shapes.ts`. No DOM.
 */

import type { Spot } from './diagram-camera';
import type { Point } from './diagram-layout';

/** The part of a flight between two plates that follow each other. */
export interface FlightPiece {
  middle: Spot;
  /** Its outline. */
  ramp: Spot[];
  /** Edges of the steps, from one side to the other. */
  steps: Array<[Spot, Spot]>;
}

/** More steps would only be a gray surface. */
const MOST_STEPS = 24;

/**
 * @param path from one end of the stairs to the other, in metres
 * @param ends heights of its first and its last point
 * @param heights of all plates; the flight is cut where it passes one
 */
export function flightPieces(
  path: readonly Point[],
  ends: readonly [number, number],
  heights: readonly number[],
  width: number,
  tread: number
): FlightPiece[] {
  const line = path.filter(
    ({ x, y }, i) => !i || x !== path[i - 1].x || y !== path[i - 1].y
  );
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    along.push(along[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = along[along.length - 1];
  const rise = ends[1] - ends[0];
  if (!length || !rise) {
    return [];
  }
  /** Both sides and the middle at a share of the length. */
  const across = (share: number): [Spot, Spot, Spot] => {
    const far = share * length;
    let i = 1;
    while (i < line.length - 1 && along[i] < far) {
      i++;
    }
    const [a, b] = [line[i - 1], line[i]];
    const step = along[i] - along[i - 1];
    const part = (far - along[i - 1]) / step;
    const [dx, dy] = [(b.x - a.x) / step, (b.y - a.y) / step];
    const [x, y] = [a.x + (b.x - a.x) * part, a.y + (b.y - a.y) * part];
    const z = ends[0] + rise * share;
    const half = width / 2;
    return [
      { x: x - dy * half, y: y + dx * half, z },
      { x: x + dy * half, y: y - dx * half, z },
      { x, y, z },
    ];
  };
  const cuts = heights
    .map((z) => (z - ends[0]) / rise)
    .filter((share) => share > 1e-6 && share < 1 - 1e-6)
    .sort((a, b) => a - b);
  const bends = along.slice(1, -1).map((far) => far / length);
  return [0, ...cuts].map((from, i) => {
    const to = cuts[i] ?? 1;
    const sides = [
      from,
      ...bends.filter((share) => share > from && share < to),
      to,
    ].map(across);
    const count = Math.min(
      MOST_STEPS,
      Math.max(3, Math.round(((to - from) * length) / tread))
    );
    return {
      middle: across((from + to) / 2)[2],
      ramp: [
        ...sides.map(([left]) => left),
        ...sides.map(([, right]) => right).reverse(),
      ],
      steps: Array.from({ length: count }, (_, step) => {
        const [left, right] = across(
          from + ((to - from) * (step + 0.5)) / count
        );
        return [left, right] as [Spot, Spot];
      }),
    };
  });
}
