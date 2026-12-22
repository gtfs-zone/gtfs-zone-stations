/** How a drawing is looked at: where it starts, and what counts as a drag. */

import type { Rect, Scene } from './diagram-svg';

export interface Look {
  zoom: number;
  x: number;
  y: number;
}

export interface Pane {
  width: number;
  height: number;
  /** Room at the top that the search box covers. */
  top: number;
}

interface Point {
  x: number;
  y: number;
}

const DRAG_PX = 4;
const MARGIN = 12;

const spansFit = ({ w, h }: Rect, { width, height, top }: Pane) =>
  w <= width && h <= height - top;

/** Offset that puts `target` in the middle, without baring an edge for it. */
function centre(
  from: number,
  size: number,
  target: number,
  start: number,
  end: number
): number {
  if (size <= end - start) {
    return (start + end - size) / 2 - from;
  }
  const wanted = (start + end) / 2 - target;
  return Math.min(start - from, Math.max(end - from - size, wanted));
}

/** At full size: all of it when it fits, else the focus in the middle. */
export function startLook(
  { bounds, focus, anchor }: Pick<Scene, 'bounds' | 'focus' | 'anchor'>,
  pane: Pane
): Look {
  if (spansFit(bounds, pane)) {
    return { zoom: 1, x: 0, y: 0 };
  }
  const { width, height, top } = pane;
  const at = focus && spansFit(focus, pane) ? focus : (anchor ?? focus);
  const middle = at
    ? { x: at.x + at.w / 2, y: at.y + at.h / 2 }
    : { x: bounds.x + bounds.w / 2, y: bounds.y };
  return {
    zoom: 1,
    x: centre(bounds.x, bounds.w, middle.x, MARGIN, width - MARGIN),
    y: centre(bounds.y, bounds.h, middle.y, top, height - MARGIN),
  };
}

/** All of the drawing, however small that makes it. */
export function wholeLook(bounds: Rect, pane: Pane): Look {
  const { width, height, top } = pane;
  const zoom = Math.min(
    1,
    (width - 2 * MARGIN) / bounds.w,
    (height - top - MARGIN) / bounds.h
  );
  return zoom === 1
    ? { zoom, x: 0, y: 0 }
    : {
        zoom,
        x: (width - bounds.w * zoom) / 2 - bounds.x * zoom,
        y:
          top + (height - MARGIN - top - bounds.h * zoom) / 2 - bounds.y * zoom,
      };
}

export function isInView(at: Rect, look: Look, pane: Pane): boolean {
  const { zoom, x, y } = look;
  return (
    at.x * zoom + x >= 0 &&
    at.y * zoom + y >= 0 &&
    (at.x + at.w) * zoom + x <= pane.width &&
    (at.y + at.h) * zoom + y <= pane.height
  );
}

/** Tells a click from the end of a drag, which must not choose anything. */
export class Press {
  private start: Point = { x: 0, y: 0 };
  dragged = false;

  down(at: Point): void {
    this.start = at;
    this.dragged = false;
  }

  /** @returns whether the pointer is dragging by now */
  move(at: Point): boolean {
    this.dragged ||=
      Math.hypot(at.x - this.start.x, at.y - this.start.y) >= DRAG_PX;
    return this.dragged;
  }
}
