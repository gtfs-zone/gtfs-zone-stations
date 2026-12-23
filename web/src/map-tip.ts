/** The words beside the pointer on the map, as the diagrams show them. */

const GAP = 12;
const EDGE = 8;

export class MapTip {
  private readonly tip = document.createElement('p');

  constructor(private readonly container: HTMLElement) {
    this.tip.className =
      'absolute left-0 top-0 z-20 hidden w-max max-w-[min(24rem,calc(100%-1rem))] whitespace-pre-line rounded bg-neutral px-2 py-1 text-xs text-neutral-content shadow-lg wrap-anywhere pointer-events-none';
    container.append(this.tip);
  }

  show(text: string, { x, y }: { x: number; y: number }): void {
    const { tip, container } = this;
    tip.textContent = text;
    tip.classList.remove('hidden');
    const { offsetWidth: w, offsetHeight: h } = tip;
    const left = Math.min(container.clientWidth - w - EDGE, x - w / 2);
    const above = y - h - GAP;
    tip.style.left = `${Math.max(EDGE, left)}px`;
    tip.style.top = `${above >= EDGE ? above : y + GAP * 1.5}px`;
  }

  hide(): void {
    this.tip.classList.add('hidden');
  }
}
