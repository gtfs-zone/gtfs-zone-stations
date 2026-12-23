/**
 * The pane that takes the map's place: draws the focused station as layers or
 * as a graph, and turns clicks into the thing that was clicked. It holds how
 * the drawing is looked at (zoom, orbit, gap, boxes that are opened) and never
 * what is selected.
 */

import { sameLocation } from 'gtfs-zone-web-common/ui/page-state-manager';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import {
  farthestFirst,
  orbitBy,
  type Frame,
  type Orbit,
  type Spot,
} from './diagram-camera';
import { Gestures, type Steered } from './diagram-gestures';
import { graphScene } from './diagram-graph';
import { layersScene } from './diagram-layers';
import { layoutStation, type StationLayout } from './diagram-layout';
import { legendEntries, legendMarkup } from './diagram-legend';
import {
  isInView,
  heldLook,
  insideLook,
  startLook,
  turnedLook,
  wholeLook,
  zoomedLook,
  zoomRange,
  type Look,
  type Pane,
} from './diagram-look';
import { pivotAt, pivotInSight } from './diagram-pivot';
import { orbitMark, type Palette, type Scene } from './diagram-svg';
import { STEPS, ZoomMotion } from './diagram-zoom';
import { t } from './i18n/messages';
import { floorShift } from './labels';
import type { ViewKind } from './map-view';
import { focusedShape, type PageState } from './page-state';
import { shapesOnPlates, type PlateShapes } from './plate-shapes';
import { OSM_CREDIT } from './shape-look';
import { stopsWithin } from './shape-relations';
import type { StationGraph } from './station-graph';
import type { ShapeKind, StationShapes } from './station-shapes';

export interface DiagramOptions {
  onNode: (stopId: string) => void;
  onPathway: (pathwayId: string) => void;
  onLevel: (levelId: string) => void;
  onShape: (shapeId: string) => void;
  onEmpty: () => void;
  /** How far OSM's floors are to be moved; null to leave it to the data. */
  onFloors: (floors: number | null) => void;
}

/** Theme variables, so that a change of theme needs no new drawing. */
const PALETTE: Palette = {
  surface: 'var(--color-base-100)',
  ground: 'var(--color-base-200)',
  text: 'var(--color-base-content)',
  accent: 'var(--color-primary)',
  onAccent: 'var(--color-primary-content)',
};

/** What the search box and the switch below it cover. */
const TOP = 104;
/** How long the view rests before labels are placed for the new zoom. */
const SETTLE_MS = 160;

/** What a press of a button turns, in radians. */
const TURN_STEP = Math.PI / 6;

const THINGS =
  '[data-node], [data-pathway], [data-level], [data-box], [data-shape]';

const button = (action: string, label: string, path: string, only = '') =>
  `<button type="button" class="btn btn-sm btn-square btn-ghost ${only}" data-act="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">` +
  `<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;

function markup(): string {
  return `
    <div class="relative flex-1 min-h-0">
      <svg class="absolute inset-0 h-full w-full touch-none select-none cursor-grab active:cursor-grabbing" role="group" tabindex="0"></svg>
      <p data-part="notice" class="absolute inset-0 flex items-center justify-center p-6 text-center text-sm opacity-70 pointer-events-none"></p>
      <button type="button" data-part="orbit" data-act="reset" class="absolute bottom-1 right-1 hidden size-20 touch-none select-none rounded-full border border-base-300 bg-base-100/80 cursor-move" title="${escapeHtml(t('diagram.orbit'))}" aria-label="${escapeHtml(t('diagram.orbit'))}"><svg class="size-full" viewBox="-40 -40 80 80" aria-hidden="true"></svg></button>
      <p data-part="credit" class="absolute bottom-1 left-2 hidden rounded bg-base-100/80 px-1 text-[11px]">${OSM_CREDIT}</p>
      <p data-part="tip" class="absolute z-20 hidden w-max max-w-[min(24rem,calc(100%-1rem))] whitespace-pre-line rounded bg-neutral px-2 py-1 text-xs text-neutral-content shadow-lg wrap-anywhere pointer-events-none"></p>
    </div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-base-300 bg-base-100 px-3 py-1.5 text-xs">
      <div class="contents md:flex md:flex-col md:items-start md:gap-1">
        <div class="flex items-center">
          ${button('out', t('diagram.zoomOut'), 'M5 12h14')}
          ${button('in', t('diagram.zoomIn'), 'M12 5v14M5 12h14')}
          ${button('fit', t('diagram.fit'), 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')}
          <span class="contents" data-only="layers">
            ${button('left', t('diagram.turnLeft'), 'M4 4v6h6M4.5 10a8 8 0 1 1-.5 5')}
            ${button('right', t('diagram.turnRight'), 'M20 4v6h-6M19.5 10a8 8 0 1 0 .5 5')}
            ${button('reset', t('diagram.reset'), 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 9v3l2 2')}
            <input type="range" class="range range-xs w-24 ml-2" min="0.4" max="2.4" step="0.1" value="1" title="${escapeHtml(t('diagram.gap'))}" aria-label="${escapeHtml(t('diagram.gap'))}" />
          </span>
        </div>
        <div data-part="floors" role="group" aria-label="${escapeHtml(t('floors.label'))}" class="hidden items-center">
          ${button('floors-down', t('floors.down'), 'M5 12h14')}
          <output class="min-w-32 whitespace-nowrap px-1 text-center tabular-nums"></output>
          ${button('floors-up', t('floors.up'), 'M12 5v14M5 12h14')}
          <button type="button" class="btn btn-sm ml-1 px-2" data-act="floors-auto" title="${escapeHtml(t('floors.autoTitle'))}">${escapeHtml(t('floors.auto'))}</button>
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-ghost order-1 ml-auto md:order-2" data-act="legend" aria-controls="diagram-key">${escapeHtml(t('diagram.legend'))}</button>
      <div id="diagram-key" class="order-2 max-h-[40vh] min-w-0 basis-full space-y-1.5 overflow-y-auto pb-1 md:order-1 md:flex-1 md:basis-0">
        <div data-part="legend" class="space-y-1"></div>
      </div>
    </div>`;
}

export class DiagramView {
  private readonly svg: SVGSVGElement;
  private readonly notice: HTMLElement;
  private readonly orbitControl: HTMLElement;
  private readonly floors: HTMLElement;
  private readonly legend: HTMLElement;
  private readonly credit: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly layouts = new WeakMap<StationGraph, StationLayout>();
  private kind: ViewKind = 'map';
  private readonly onPlates = new WeakMap<StationShapes, PlateShapes>();
  private graph: StationGraph | null = null;
  private shapes: StationShapes | null = null;
  private isAutoFloors = true;
  private state: PageState = { type: 'home' };
  private scene: Scene | null = null;
  /** Null for the side that shows most, which depends on the pane. */
  private orbit: Orbit | null = null;
  /** What the elements of the drawing that move are, by their mover. */
  private moving: Array<[element: Element, attribute: string][]> = [];
  private gaps: Array<{
    element: Element;
    children: Element[];
    order: string;
  }> = [];
  /** The orbit and the zoom that the elements stand for. */
  private posed = '';
  /** Names are at their full size at zoom 1. */
  private look: Look = { zoom: 1, x: 0, y: 0 };
  /**
   * Until the reader pans, zooms or drags it round, turning it by a button or
   * a key keeps the station in sight.
   */
  private isWhole = false;
  /** Boxes of the graph that name every node. */
  private expanded = new Set<string>();
  /** What the tip is about. */
  private tipped: SVGElement | null = null;
  /** The OSM shape that is pointed at, which can be more than one element. */
  private hovered: string | null = null;
  private readonly gestures: Gestures;
  private readonly motion = new ZoomMotion(
    () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
  /** What the station turns around until the reader looks elsewhere. */
  private pivot: Spot | null = null;
  /** Whether the pane had a size when the drawing was first shown. */
  private started = false;
  private settling = 0;
  private frame = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly options: DiagramOptions
  ) {
    root.innerHTML = markup();
    this.svg = root.querySelector<SVGSVGElement>('svg[role="group"]')!;
    this.notice = root.querySelector<HTMLElement>('[data-part="notice"]')!;
    this.orbitControl = root.querySelector<HTMLElement>('[data-part="orbit"]')!;
    this.floors = root.querySelector<HTMLElement>('[data-part="floors"]')!;
    this.legend = root.querySelector<HTMLElement>('[data-part="legend"]')!;
    this.credit = root.querySelector<HTMLElement>('[data-part="credit"]')!;
    this.tip = root.querySelector<HTMLElement>('[data-part="tip"]')!;
    this.slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
    this.slider.addEventListener('input', () => {
      this.pivot = null;
      this.draw();
      this.keepInside();
    });
    root.addEventListener('click', (event) => this.onClick(event));
    this.svg.addEventListener('keydown', (event) => {
      const isKey = event.key === 'Enter' || event.key === ' ';
      if (isKey && event.target !== this.svg) {
        event.preventDefault();
        this.choose(event.target as Element);
      }
    });
    this.gestures = new Gestures(this.svg, this.orbitControl, this.steered());
    this.listenToTips();
    this.setKey(window.matchMedia('(min-width: 768px)').matches);
    this.setBottomPadding(0);
    new ResizeObserver(() => {
      this.pivot = null;
      this.draw();
      if (!this.started || this.isFocusOutside()) {
        this.start();
      } else {
        this.keepInside();
      }
    }).observe(this.svg);
  }

  /**
   * @param notice what to say while there is no graph to draw
   * @param shapes what OpenStreetMap has there, while it is shown
   * @param isAutoFloors whether how far they are moved is worked out
   */
  show(
    kind: ViewKind,
    graph: StationGraph | null,
    state: PageState,
    notice: string,
    shapes: StationShapes | null,
    isAutoFloors: boolean
  ): void {
    const shown = kind !== 'map';
    this.pivot = null;
    const isNew = kind !== this.kind || graph !== this.graph;
    if (isNew) {
      this.motion.stop();
      this.look = { zoom: 1, x: 0, y: 0 };
    }
    if (graph !== this.graph) {
      this.orbit = null;
      this.expanded.clear();
    }
    const isShifted =
      !isNew &&
      sameLocation(state, this.state) &&
      shapes !== null &&
      this.shapes !== null &&
      shapes.shift !== this.shapes.shift;
    const held = isShifted ? this.scene?.pose : undefined;
    const isMoved = kind === 'graph' && state !== this.state;
    this.kind = kind;
    this.graph = graph;
    this.shapes = shapes;
    this.isAutoFloors = isAutoFloors;
    this.state = state;
    this.notice.textContent = graph ? '' : notice;
    this.root.classList.toggle('hidden', !shown);
    this.root.classList.toggle('flex', shown);
    for (const part of this.root.querySelectorAll<HTMLElement>('[data-only]')) {
      part.className = part.dataset.only === kind ? 'contents' : 'hidden';
    }
    this.draw();
    this.started = this.scene !== null;
    if (held && this.isWhole) {
      this.keepInside();
      return;
    }
    if (held && this.scene?.pose) {
      const orbit = this.orbit ?? held.rest;
      const { pose } = this.scene;
      this.look = heldLook(held, pose, orbit, this.look, this.pane());
      this.moved();
      return;
    }
    // Without a focus the boxes fold, which moves all of the graph.
    if (isNew || this.isFocusOutside() || (isMoved && !this.scene?.focus)) {
      this.start();
    }
  }

  /** Height of the pane that the phone's bottom sheet covers. */
  setBottomPadding(pixels: number): void {
    this.root.style.bottom = `calc(var(--dock-height, 0px) + ${pixels}px)`;
  }

  private layout(graph: StationGraph): StationLayout {
    let layout = this.layouts.get(graph);
    if (!layout) {
      this.layouts.set(graph, (layout = layoutStation(graph)));
    }
    return layout;
  }

  private plateShapes(layout: StationLayout): PlateShapes | null {
    const { shapes } = this;
    if (this.kind !== 'layers' || !shapes) {
      return null;
    }
    let plates = this.onPlates.get(shapes);
    if (!plates) {
      this.onPlates.set(shapes, (plates = shapesOnPlates(layout, shapes)));
    }
    return plates;
  }

  /** Shows how far OSM's floors are moved, where any shape has one. */
  private showFloors(): void {
    const { shapes, floors, isAutoFloors } = this;
    const hasLevels = shapes?.shapes.some(({ osmLevels }) => osmLevels.length);
    const shown =
      this.kind === 'layers' && this.graph !== null && Boolean(hasLevels);
    floors.classList.toggle('hidden', !shown);
    floors.classList.toggle('flex', shown);
    if (!shapes || !shown) {
      return;
    }
    const output = floors.querySelector('output')!;
    const text = t('floors.value', { shift: floorShift(shapes.shift) });
    // Setting the same text again could have it read out again.
    if (output.textContent !== text) {
      output.textContent = text;
    }
    const auto = floors.querySelector('[data-act="floors-auto"]')!;
    auto.classList.toggle('btn-primary', isAutoFloors);
    auto.setAttribute('aria-pressed', String(isAutoFloors));
  }

  private pane(): Pane {
    const { clientWidth: width, clientHeight: height } = this.svg;
    return { width, height, top: Math.min(TOP, height / 3) };
  }

  private draw(): void {
    window.clearTimeout(this.settling);
    const tipped = this.tipped && this.elementsLike(this.tipped);
    const nth = tipped?.indexOf(this.tipped!) ?? 0;
    const pane = this.pane();
    const { width, height } = pane;
    this.orbitControl.classList.toggle(
      'hidden',
      this.kind !== 'layers' || !this.graph
    );
    this.showFloors();
    if (this.kind === 'map' || !this.graph || !width || !height) {
      this.scene = null;
      this.hover(null);
      this.svg.replaceChildren();
      this.credit.classList.add('hidden');
      return;
    }
    const layout = this.layout(this.graph);
    if (!layout.nodes.size) {
      this.notice.textContent = t('diagram.empty');
    }
    const shapes = this.plateShapes(layout);
    const shape = focusedShape(this.state, this.shapes);
    this.scene =
      this.kind === 'layers'
        ? layersScene(this.graph, layout, this.state, {
            ...pane,
            palette: PALETTE,
            orbit: this.orbit,
            gap: Number(this.slider.value),
            zoom: this.look.zoom,
            shapes,
            shape,
          })
        : graphScene(this.graph, layout, this.state, {
            ...pane,
            palette: PALETTE,
            expanded: this.expanded,
            // It is not in the graph itself, which without a node to light
            // would only be dimmed.
            shape:
              shape && stopsWithin(this.graph, shape).length ? shape : null,
          });
    const focused = this.svg.contains(document.activeElement)
      ? keyOf(document.activeElement)
      : null;
    this.svg.innerHTML = `<g data-part="world">${this.scene.markup}</g>`;
    this.collectMoving();
    this.svg.setAttribute('aria-label', t(`view.${this.kind}`));
    this.legend.innerHTML = legendMarkup(
      legendEntries(layout, this.kind),
      PALETTE,
      // Also of floors without a plate: moving the floors must not make the
      // legend longer, which would leave the drawing another height.
      shapes && this.shapes ? kindsWithLevels(this.shapes) : []
    );
    this.credit.classList.toggle('hidden', !shapes?.kinds.length);
    this.markHovered();
    const before = this.tipped;
    this.tipped = null;
    this.showTip((before && this.elementsLike(before)[nth]) ?? null);
    this.place();
    if (focused) {
      [...this.svg.querySelectorAll<SVGElement>('[tabindex]')]
        .find((element) => keyOf(element) === focused)
        ?.focus({ preventScroll: true });
    }
  }

  /** Finds what has to move with the orbit once, and not in each frame. */
  private collectMoving(): void {
    const { movers = [], frame } = this.scene?.pose ?? {};
    this.moving = movers.map(() => []);
    for (const element of this.svg.querySelectorAll<SVGElement>(
      '[data-mover]'
    )) {
      const mover = Number(element.dataset.mover);
      this.moving[mover].push([element, movers[mover].attribute]);
    }
    this.gaps = [...this.svg.querySelectorAll<SVGElement>('[data-gap]')].map(
      (element) => {
        const children = [...element.children];
        return { element, children, order: children.map((_, i) => i).join() };
      }
    );
    this.posed = frame ? poseKey(frame) : '';
  }

  /** The drawing from the current orbit, with the tip beside its thing. */
  private place(): void {
    this.pose();
    this.placeTip();
  }

  /** What is pinned keeps its size. */
  private pose(): void {
    const { zoom, x, y } = this.look;
    this.svg
      .querySelector('[data-part="world"]')
      ?.setAttribute('transform', `translate(${x} ${y}) scale(${zoom})`);
    const { pose } = this.scene ?? {};
    if (!pose) {
      return;
    }
    const frame = pose.seenFrom(this.orbit ?? pose.rest, zoom);
    this.orbitControl.querySelector('svg')!.innerHTML = orbitMark(
      frame.orbit,
      PALETTE
    );
    if (this.posed === poseKey(frame)) {
      return;
    }
    this.posed = poseKey(frame);
    pose.movers.forEach((mover, i) => {
      const value = mover.at(frame);
      for (const [element, attribute] of this.moving[i]) {
        element.setAttribute(attribute, value);
      }
    });
    pose.gaps.forEach((nearness, i) => {
      const gap = this.gaps[i];
      const order = farthestFirst(nearness(frame));
      if (gap.order !== order.join()) {
        gap.order = order.join();
        gap.element.append(...order.map((child) => gap.children[child]));
      }
    });
  }

  /** Has all of the station in sight, unless the reader chose otherwise. */
  private keepInside(): void {
    const { pose } = this.scene ?? {};
    if (pose && this.isWhole) {
      const frame = pose.seenFrom(this.orbit ?? pose.rest, 1);
      this.look = insideLook(pose.boxIn(frame), this.pane());
      this.moved();
    }
  }

  /** Turns it around the pivot, which stays where it is. */
  private turn(change: (orbit: Orbit) => Orbit): void {
    const { pose } = this.scene ?? {};
    if (!pose) {
      return;
    }
    const { look } = this;
    const before = pose.seenFrom(this.orbit ?? pose.rest, look.zoom);
    this.orbit = change(before.orbit);
    if (this.isWhole) {
      this.keepInside();
      return;
    }
    this.pivot ??= pivotInSight(pose, before, look, this.pane());
    const after = pose.seenFrom(this.orbit, look.zoom);
    this.look = turnedLook(before, after, look, this.pivot);
    this.moved();
  }

  private grab(at: Pick<DOMPoint, 'x' | 'y'> | null): void {
    const { pose } = this.scene ?? {};
    if (!pose) {
      return;
    }
    const { look } = this;
    const frame = pose.seenFrom(this.orbit ?? pose.rest, look.zoom);
    this.pivot = at
      ? pivotAt(at, pose, frame, look, this.pane())
      : pivotInSight(pose, frame, look, this.pane());
    this.isWhole = false;
  }

  private steered(): Steered {
    return {
      canTurn: () => Boolean(this.scene?.pose),
      pan: (dx, dy) => {
        this.hideTip();
        this.lookFrom({
          ...this.look,
          x: this.look.x + dx,
          y: this.look.y + dy,
        });
        this.moved();
      },
      zoomBy: (levels, around) => {
        this.motion.stop();
        this.zoomTo(this.within(this.level() + levels), around);
        this.moved();
      },
      zoomStep: (levels, by, around) => this.zoomStep(levels, by, around),
      wheel: (turn, around) => {
        if (this.scene) {
          this.motion.wheel(turn, around, performance.now());
          this.moved();
        }
      },
      grab: (at) => this.grab(at),
      turn: (change) => this.turn(change),
      release: () => {
        this.pivot = null;
      },
    };
  }

  /** As on a map: one more is twice as large. */
  private level(): number {
    return Math.log2(this.look.zoom);
  }

  /** What is already beyond the limits, by a smaller pane, may stay there. */
  private within(level: number): number {
    if (!this.scene) {
      return level;
    }
    const range = zoomRange(this.scene, this.orbit, this.pane());
    const [least, most] = range.map(Math.log2);
    const now = this.level();
    return Math.min(Math.max(most, now), Math.max(Math.min(least, now), level));
  }

  private zoomTo(level: number, around: { x: number; y: number }): void {
    this.lookFrom(zoomedLook(this.look, 2 ** level, around));
  }

  private zoomStep(
    levels: number,
    by: keyof typeof STEPS,
    around = { x: this.svg.clientWidth / 2, y: this.svg.clientHeight / 2 }
  ): void {
    if (this.scene) {
      const [now, from] = [performance.now(), this.level()];
      const to = this.within(from + levels);
      this.motion.to(from, to, around, now, STEPS[by]);
      this.moved();
    }
  }

  /** The reader chose where to look. */
  private lookFrom(look: Look): void {
    this.look = look;
    this.isWhole = false;
    if (!this.gestures.isHeld) {
      this.pivot = null;
    }
  }

  private moved(): void {
    window.cancelAnimationFrame(this.frame);
    this.frame = window.requestAnimationFrame(() => {
      const { motion } = this;
      if (motion.isBusy) {
        const before = this.level();
        const level = motion.frame(before, performance.now(), (each) =>
          this.within(each)
        );
        if (level !== before) {
          this.zoomTo(level, motion.around);
        }
      }
      this.place();
      if (motion.isBusy) {
        this.moved();
      }
    });
    window.clearTimeout(this.settling);
    if (this.kind === 'layers') {
      this.settling = window.setTimeout(() => {
        // A new drawing would take the elements from under the fingers.
        if (this.gestures.isHeld || this.motion.isBusy) {
          this.moved();
        } else {
          this.draw();
        }
      }, SETTLE_MS);
    }
  }

  private start(): void {
    this.motion.stop();
    this.pivot = null;
    if (this.scene) {
      this.started = true;
      if (this.look.zoom !== 1) {
        this.look = { zoom: 1, x: 0, y: 0 };
        this.draw();
      }
      this.look = startLook(this.scene, this.pane());
      this.isWhole = this.look.x === 0 && this.look.y === 0;
      this.place();
    }
  }

  private reset(): void {
    this.orbit = null;
    this.look = { zoom: 1, x: 0, y: 0 };
    this.draw();
    this.start();
  }

  private fit(): void {
    this.motion.stop();
    this.pivot = null;
    if (this.scene) {
      this.isWhole = true;
      if (this.scene.pose) {
        this.keepInside();
      } else {
        this.look = wholeLook(this.scene.bounds, this.pane());
        this.draw();
      }
    }
  }

  /** Lists every node of a box or folds it, the box staying where it is. */
  private toggleBox(id: string): void {
    const before = this.scene?.boxes?.get(id);
    if (!this.expanded.delete(id)) {
      this.expanded.add(id);
    }
    this.draw();
    const after = this.scene?.boxes?.get(id);
    if (before && after) {
      const { look } = this;
      look.x += (before.x - after.x) * look.zoom;
      look.y += (before.y - after.y) * look.zoom;
      this.place();
    }
  }

  private setKey(open: boolean): void {
    this.root.querySelector('#diagram-key')!.classList.toggle('hidden', !open);
    this.root
      .querySelector('[data-act="legend"]')!
      .setAttribute('aria-expanded', String(open));
  }

  /** Every element with a tip that stands for the same thing. */
  private elementsLike(element: Element): SVGElement[] {
    const key = keyOf(element);
    return key === null
      ? []
      : [...this.svg.querySelectorAll<SVGElement>('[data-tip]')].filter(
          (each) => keyOf(each) === key
        );
  }

  private hideTip(): void {
    this.tipped = null;
    this.tip.classList.add('hidden');
  }

  private showTip(target: Element | null): void {
    const about = target?.closest<SVGElement>('[data-tip]');
    if (!about || !this.svg.contains(about)) {
      this.hideTip();
    } else if (about !== this.tipped) {
      this.tipped = about;
      this.tip.textContent = about.dataset.tip!;
      this.tip.classList.remove('hidden');
      this.placeTip();
    }
  }

  private placeTip(): void {
    const { tip, svg, tipped: about } = this;
    if (!about) {
      return;
    }
    const pane = svg.getBoundingClientRect();
    const at = about.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = tip;
    const middle = at.left + at.width / 2 - pane.left;
    const above = at.top - pane.top - h - 6;
    const left = Math.max(8, Math.min(pane.width - w - 8, middle - w / 2));
    const below = Math.min(pane.height - h - 8, at.bottom - pane.top + 6);
    tip.style.left = `${left}px`;
    tip.style.top = `${above >= 8 ? above : below}px`;
  }

  /**
   * What is meant at the pointer: a node or a pathway that an OSM shape is over
   * wins over it, unless a plate covers it too.
   */
  private under({ target, clientX, clientY }: MouseEvent): Element {
    const top = target as Element;
    if (!top.closest('[data-shape]')) {
      return top;
    }
    for (const element of document.elementsFromPoint(clientX, clientY)) {
      if (element.closest('[data-node], [data-pathway]')) {
        return element;
      }
      if (!element.closest('[data-shape]')) {
        break;
      }
    }
    return top;
  }

  private hover(target: Element | null): void {
    const shape = target?.closest<SVGElement>('[data-shape]')?.dataset.shape;
    if (this.hovered !== (shape ?? null)) {
      this.hovered = shape ?? null;
      this.markHovered();
    }
    this.showTip(target);
  }

  private markHovered(): void {
    for (const element of this.svg.querySelectorAll('.is-hovered')) {
      element.classList.remove('is-hovered');
    }
    if (this.hovered !== null) {
      const id = CSS.escape(this.hovered);
      for (const element of this.svg.querySelectorAll(`[data-shape="${id}"]`)) {
        element.classList.add('is-hovered');
      }
    }
  }

  private listenToTips(): void {
    const { svg } = this;
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' && !this.gestures.isPressed) {
        this.hover(this.under(event));
      }
    };
    svg.addEventListener('pointerover', over);
    // A node under a shape is reached without leaving the shape.
    svg.addEventListener('pointermove', over);
    svg.addEventListener('pointerleave', () => this.hover(null));
    svg.addEventListener('focusin', (event) => {
      const target = event.target as Element;
      if (target.matches(':focus-visible')) {
        this.showTip(target);
      }
    });
    svg.addEventListener('focusout', () => this.hideTip());
  }

  private isFocusOutside(): boolean {
    const { focus, anchor } = this.scene ?? {};
    const pane = this.pane();
    // A focus with too much around it to see at once is itself what counts.
    return (
      Boolean(focus) &&
      !isInView(focus!, this.look, pane) &&
      !(anchor && isInView(anchor, this.look, pane))
    );
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act) {
      this.act(act);
    } else if (this.svg.contains(target) && !this.gestures.wasDragged) {
      this.choose(this.under(event), event.detail > 1);
    }
  }

  private act(act: string): void {
    switch (act) {
      case 'in':
      case 'out':
        this.zoomStep(act === 'in' ? 1 : -1, 'button');
        break;
      case 'fit':
        this.fit();
        break;
      case 'legend':
        this.setKey(
          this.root.querySelector('#diagram-key')!.classList.contains('hidden')
        );
        break;
      case 'left':
      case 'right':
        this.turn((orbit) =>
          orbitBy(orbit, act === 'left' ? TURN_STEP : -TURN_STEP, 0)
        );
        break;
      case 'reset':
        this.reset();
        break;
      case 'floors-down':
      case 'floors-up':
        this.options.onFloors(
          (this.shapes?.shift ?? 0) + (act === 'floors-up' ? 1 : -1)
        );
        break;
      case 'floors-auto':
        this.options.onFloors(null);
        break;
    }
  }

  /** @param repeated the second click of a double click, or a later one */
  private choose(target: Element, repeated = false): void {
    const { node, pathway, level, box, shape } =
      target.closest<SVGElement>(THINGS)?.dataset ?? {};
    if (node !== undefined) {
      this.options.onNode(node);
    } else if (pathway !== undefined) {
      this.options.onPathway(pathway);
    } else if (level !== undefined) {
      this.options.onLevel(level);
    } else if (box !== undefined) {
      this.toggleBox(box);
    } else if (shape !== undefined) {
      this.options.onShape(shape);
    } else if (!repeated) {
      this.options.onEmpty();
    }
  }
}

const kindsWithLevels = ({ shapes, kinds }: StationShapes): ShapeKind[] => {
  const placed = new Set(
    shapes.flatMap(({ kind, osmLevels }) => (osmLevels.length ? [kind] : []))
  );
  return kinds.filter((kind) => placed.has(kind));
};

/** Names what an element stands for, the same in the next drawing. */
function keyOf(element: Element | null): string | null {
  const { node, pathway, level, box, shape } =
    (element as SVGElement | null)?.dataset ?? {};
  const [kind, id] = Object.entries({ node, pathway, level, box, shape }).find(
    ([, value]) => value !== undefined
  ) ?? [null];
  return kind && `${kind} ${id}`;
}

const poseKey = ({ orbit: { yaw, pitch }, zoom }: Frame): string =>
  `${yaw} ${pitch} ${zoom}`;
