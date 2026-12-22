/**
 * The pane that takes the map's place: draws the focused station as layers or
 * as a graph, and turns clicks into the thing that was clicked. It holds how
 * the drawing is looked at (zoom, turn, gap) and never what is selected.
 */

import {
  PATHWAY_CATEGORY_ORDER,
  modesInCategory,
} from 'gtfs-zone-web-common/map/pathway-style';
import { stopTypeLabel } from 'gtfs-zone-web-common/ui/breadcrumb-trail';
import { escapeHtml } from 'gtfs-zone-web-common/util/escape-html';
import { graphScene } from './diagram-graph';
import { layersScene } from './diagram-layers';
import { layoutStation, type StationLayout } from './diagram-layout';
import {
  modeColor,
  modeDash,
  modeIcon,
  nodeMark,
  type Palette,
  type Scene,
} from './diagram-svg';
import { t } from './i18n/messages';
import { modeName } from './labels';
import type { ViewKind } from './map-view';
import type { PageState } from './page-state';
import type { StationGraph } from './station-graph';

export interface DiagramOptions {
  onNode: (stopId: string) => void;
  onPathway: (pathwayId: string) => void;
  onLevel: (levelId: string) => void;
  onEmpty: () => void;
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
const [MIN_ZOOM, MAX_ZOOM] = [0.4, 14];
const DRAG_PX = 4;
/** How long the view rests before labels are placed for the new zoom. */
const SETTLE_MS = 160;

const THINGS = '[data-node], [data-pathway], [data-level]';

const button = (action: string, label: string, path: string, only = '') =>
  `<button type="button" class="btn btn-sm btn-square btn-ghost ${only}" data-act="${action}" title="${escapeHtml(label)}" aria-label="${escapeHtml(label)}">` +
  `<svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg></button>`;

function legend(): string {
  const mark = (content: string) =>
    `<svg class="size-5 shrink-0" viewBox="-10 -10 20 20">${content}</svg>`;
  const row = (sample: string, text: string) =>
    `<li class="flex items-center gap-2">${sample}${escapeHtml(text)}</li>`;
  const look = { estimated: false, focused: false };
  const nodes = [0, 2, 3, 4].map((type) =>
    row(
      mark(nodeMark(type, look, PALETTE)),
      type === 0 ? t('stop.platform') : stopTypeLabel(type)
    )
  );
  const guessed = `<li class="contents" data-only="layers"><span class="flex items-center gap-2">${mark(nodeMark(3, { ...look, estimated: true }, PALETTE))}${escapeHtml(t('diagram.estimated'))}</span></li>`;
  const modes = PATHWAY_CATEGORY_ORDER.flatMap(modesInCategory).map((mode) => {
    const line = `<path d="M-20 0H20" stroke="${modeColor(String(mode))}" stroke-width="2.5"${modeDash(String(mode), 2.5)}/>`;
    return row(
      `<svg class="h-5 w-10 shrink-0" viewBox="-20 -10 40 20">${line}${modeIcon(String(mode), 15)}</svg>`,
      modeName(String(mode))
    );
  });
  return `<ul class="space-y-1">${nodes.join('')}${guessed}</ul><ul class="space-y-1">${modes.join('')}</ul>`;
}

function markup(): string {
  return `
    <div class="relative flex-1 min-h-0">
      <svg class="absolute inset-0 h-full w-full touch-none select-none cursor-grab active:cursor-grabbing" role="group"></svg>
      <p data-part="notice" class="absolute inset-0 flex items-center justify-center p-6 text-center text-sm opacity-70 pointer-events-none"></p>
    </div>
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-base-300 bg-base-100 px-3 py-1.5 text-xs">
      <div class="flex items-center">
        ${button('out', t('diagram.zoomOut'), 'M5 12h14')}
        ${button('in', t('diagram.zoomIn'), 'M12 5v14M5 12h14')}
        ${button('fit', t('diagram.fit'), 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')}
        <span class="contents" data-only="layers">
          ${button('left', t('diagram.turnLeft'), 'M4 4v6h6M4.5 10a8 8 0 1 1-.5 5')}
          ${button('right', t('diagram.turnRight'), 'M20 4v6h-6M19.5 10a8 8 0 1 0 .5 5')}
          <input type="range" class="range range-xs w-24 ml-2" min="0.4" max="2.4" step="0.1" value="1" title="${escapeHtml(t('diagram.gap'))}" aria-label="${escapeHtml(t('diagram.gap'))}" />
        </span>
      </div>
      <p data-part="notes" class="order-last basis-full opacity-70 line-clamp-3 md:order-none md:basis-0 md:flex-1 md:line-clamp-none"></p>
      <details class="dropdown dropdown-top dropdown-end ml-auto">
        <summary class="btn btn-sm btn-ghost">${escapeHtml(t('diagram.legend'))}</summary>
        <div class="dropdown-content z-10 mb-2 flex w-max max-w-[calc(100vw-2rem)] gap-6 rounded-box border border-base-300 bg-base-100 p-3 shadow-lg">${legend()}</div>
      </details>
    </div>`;
}

export class DiagramView {
  private readonly svg: SVGSVGElement;
  private readonly notice: HTMLElement;
  private readonly notes: HTMLElement;
  private readonly slider: HTMLInputElement;
  private readonly layouts = new WeakMap<StationGraph, StationLayout>();
  private kind: ViewKind = 'map';
  private graph: StationGraph | null = null;
  private state: PageState = { type: 'home' };
  private scene: Scene | null = null;
  private turns = 0;
  /** The drawing fits the pane at zoom 1 and offset 0. */
  private look = { zoom: 1, x: 0, y: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private dragged = false;
  private settling = 0;
  private frame = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly options: DiagramOptions
  ) {
    root.innerHTML = markup();
    this.svg = root.querySelector<SVGSVGElement>('svg[role="group"]')!;
    this.notice = root.querySelector<HTMLElement>('[data-part="notice"]')!;
    this.notes = root.querySelector<HTMLElement>('[data-part="notes"]')!;
    this.slider = root.querySelector<HTMLInputElement>('input[type="range"]')!;
    this.slider.addEventListener('input', () => this.draw());
    root.addEventListener('click', (event) => this.onClick(event));
    this.svg.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        this.choose(event.target as Element);
      }
    });
    this.listenToGestures();
    this.setBottomPadding(0);
    new ResizeObserver(() => this.draw()).observe(this.svg);
  }

  /** @param notice what to say while there is no graph to draw */
  show(
    kind: ViewKind,
    graph: StationGraph | null,
    state: PageState,
    notice: string
  ): void {
    const shown = kind !== 'map';
    if (kind !== this.kind || graph !== this.graph) {
      this.look = { zoom: 1, x: 0, y: 0 };
    }
    if (graph !== this.graph) {
      this.turns = 0;
    }
    this.kind = kind;
    this.graph = graph;
    this.state = state;
    this.notice.textContent = graph ? '' : notice;
    this.root.classList.toggle('hidden', !shown);
    this.root.classList.toggle('flex', shown);
    for (const part of this.root.querySelectorAll<HTMLElement>('[data-only]')) {
      part.className = part.dataset.only === kind ? 'contents' : 'hidden';
    }
    this.draw();
    if (this.isFocusOutside()) {
      this.fit();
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

  private draw(): void {
    window.clearTimeout(this.settling);
    const { clientWidth: width, clientHeight: height } = this.svg;
    if (this.kind === 'map' || !this.graph || !width || !height) {
      this.scene = null;
      this.svg.replaceChildren();
      this.notes.textContent = '';
      return;
    }
    const layout = this.layout(this.graph);
    if (!layout.nodes.size) {
      this.notice.textContent = t('diagram.empty');
    }
    const top = Math.min(TOP, height / 3);
    const pane = { width, height, top, palette: PALETTE };
    this.scene =
      this.kind === 'layers'
        ? layersScene(this.graph, layout, this.state, {
            ...pane,
            turns: this.turns,
            gap: Number(this.slider.value),
            zoom: this.look.zoom,
          })
        : graphScene(this.graph, layout, this.state, pane);
    const focused = this.svg.contains(document.activeElement)
      ? keyOf(document.activeElement)
      : null;
    this.svg.innerHTML = `<g data-part="world">${this.scene.markup}</g>`;
    this.svg.setAttribute('aria-label', t(`view.${this.kind}`));
    this.notes.textContent = this.scene.notes.join(' ');
    this.place();
    if (focused) {
      [...this.svg.querySelectorAll<SVGElement>('[tabindex]')]
        .find((element) => keyOf(element) === focused)
        ?.focus({ preventScroll: true });
    }
  }

  /** Moves the drawing; what is pinned keeps its size on screen. */
  private place(): void {
    const { zoom, x, y } = this.look;
    this.svg
      .querySelector('[data-part="world"]')
      ?.setAttribute('transform', `translate(${x} ${y}) scale(${zoom})`);
    for (const pin of this.svg.querySelectorAll<SVGElement>('.pin')) {
      const { x: left, y: top } = pin.dataset;
      pin.setAttribute(
        'transform',
        `translate(${left} ${top}) scale(${1 / zoom})`
      );
    }
  }

  private moved(): void {
    window.cancelAnimationFrame(this.frame);
    this.frame = window.requestAnimationFrame(() => this.place());
    window.clearTimeout(this.settling);
    if (this.kind === 'layers') {
      this.settling = window.setTimeout(() => {
        // A new drawing would take the elements from under the fingers.
        if (this.pointers.size) {
          this.moved();
        } else {
          this.draw();
        }
      }, SETTLE_MS);
    }
  }

  private fit(): void {
    this.look = { zoom: 1, x: 0, y: 0 };
    this.draw();
  }

  private isFocusOutside(): boolean {
    const focus = this.scene?.focus;
    if (!focus) {
      return false;
    }
    const { zoom, x, y } = this.look;
    const { clientWidth, clientHeight } = this.svg;
    return (
      focus.x * zoom + x < 0 ||
      focus.y * zoom + y < 0 ||
      (focus.x + focus.w) * zoom + x > clientWidth ||
      (focus.y + focus.h) * zoom + y > clientHeight
    );
  }

  private zoomAt(factor: number, x: number, y: number): void {
    const { look } = this;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, look.zoom * factor));
    const by = zoom / look.zoom;
    this.look = {
      zoom,
      x: x - (x - look.x) * by,
      y: y - (y - look.y) * by,
    };
    this.moved();
  }

  private listenToGestures(): void {
    const { svg, pointers } = this;
    const at = (event: MouseEvent) => {
      const { left, top } = svg.getBoundingClientRect();
      return { x: event.clientX - left, y: event.clientY - top };
    };
    svg.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const { x, y } = at(event);
        const pixels = event.deltaY * (event.deltaMode === 1 ? 20 : 1);
        // A pinch on a trackpad comes as small steps with ctrlKey set.
        this.zoomAt(Math.exp(-pixels * (event.ctrlKey ? 0.01 : 0.002)), x, y);
      },
      { passive: false }
    );
    let start = { x: 0, y: 0 };
    svg.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) {
        return;
      }
      if (!pointers.size) {
        this.dragged = false;
        start = at(event);
      }
      pointers.set(event.pointerId, at(event));
    });
    svg.addEventListener('pointermove', (event) => {
      const before = pointers.get(event.pointerId);
      if (!before) {
        return;
      }
      const now = at(event);
      if (!this.dragged && pointers.size === 1) {
        if (Math.hypot(now.x - start.x, now.y - start.y) < DRAG_PX) {
          return;
        }
      }
      if (!this.dragged) {
        this.dragged = true;
        // Not before the drag: a captured pointer clicks the svg itself.
        pointers.forEach((_, id) => svg.setPointerCapture(id));
      }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      pointers.set(event.pointerId, now);
      if (other) {
        const spread = (p: { x: number; y: number }) =>
          Math.max(1, Math.hypot(p.x - other.x, p.y - other.y));
        this.look.x += (now.x - before.x) / 2;
        this.look.y += (now.y - before.y) / 2;
        this.zoomAt(
          spread(now) / spread(before),
          (now.x + other.x) / 2,
          (now.y + other.y) / 2
        );
      } else {
        this.look.x += now.x - before.x;
        this.look.y += now.y - before.y;
        this.moved();
      }
    });
    const end = (event: PointerEvent) => pointers.delete(event.pointerId);
    // On the window: a pointer that is not captured may be let go anywhere.
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  private onClick(event: MouseEvent): void {
    const target = event.target as Element;
    const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (act) {
      this.act(act);
    } else if (this.svg.contains(target) && !this.dragged) {
      this.choose(target);
    }
  }

  private act(act: string): void {
    const { clientWidth, clientHeight } = this.svg;
    switch (act) {
      case 'in':
      case 'out':
        this.zoomAt(
          act === 'in' ? 1.5 : 1 / 1.5,
          clientWidth / 2,
          clientHeight / 2
        );
        break;
      case 'fit':
        this.fit();
        break;
      case 'left':
      case 'right':
        this.turns = (this.turns + (act === 'left' ? 1 : 3)) % 4;
        this.draw();
        break;
    }
  }

  private choose(target: Element): void {
    const { node, pathway, level } =
      target.closest<SVGElement>(THINGS)?.dataset ?? {};
    if (node !== undefined) {
      this.options.onNode(node);
    } else if (pathway !== undefined) {
      this.options.onPathway(pathway);
    } else if (level !== undefined) {
      this.options.onLevel(level);
    } else {
      this.options.onEmpty();
    }
  }
}

/** Names what an element stands for, the same in the next drawing. */
function keyOf(element: Element | null): string | null {
  const { node, level } = (element as SVGElement | null)?.dataset ?? {};
  return node !== undefined
    ? `node ${node}`
    : level !== undefined
      ? `level ${level}`
      : null;
}
