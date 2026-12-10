import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';

interface Moment {
  time: string;
  kind: 'deploy' | 'log' | 'alert' | 'copilot' | 'action';
  text: string;
  line?: string;
}

/** The checkout incident, in the order it happened. Same events the console shows. */
const MOMENTS: Moment[] = [
  { time: '09:30', kind: 'deploy', text: 'checkout-api deployed version 4.18.2' },
  { time: '09:36', kind: 'log', text: 'checkout-api: request duration exceeded 800 ms', line: 'l-02 · WARN' },
  { time: '09:38', kind: 'log', text: 'postgres-orders: sequential scan on orders by status', line: 'l-03 · WARN' },
  { time: '09:39', kind: 'log', text: 'postgres-orders: statement timeout after 5 s', line: 'l-04 · ERROR' },
  { time: '09:40', kind: 'log', text: 'checkout-api: connection pool exhausted', line: 'l-05 · ERROR' },
  { time: '09:41', kind: 'alert', text: 'Alert fired: checkout p99 above threshold' },
  { time: '09:43', kind: 'action', text: 'Opened as SEV2, R. Iyer took command' },
  { time: '09:47', kind: 'log', text: 'payments: upstream timeout from checkout-api', line: 'l-07 · WARN' },
  { time: '09:52', kind: 'copilot', text: 'Most likely cause: postgres-orders is failing. 3 citations.' },
  { time: '09:58', kind: 'action', text: 'Connection pool raised 40 to 60 as a stopgap' },
];

@Component({
  selector: 'app-replay',
  templateUrl: './replay.html',
  styleUrl: './replay.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Replay {
  protected readonly moments = MOMENTS;
  protected readonly max = MOMENTS.length - 1;
  protected readonly index = signal(5);
  protected readonly visible = computed(() => MOMENTS.slice(0, this.index() + 1));
  protected readonly current = computed(() => MOMENTS[this.index()]);
  /** The copilot's summary appears only once the copilot has run, at 09:52. */
  protected readonly copilotReady = computed(() => this.index() >= 8);
  protected readonly progress = computed(() => (this.index() / this.max) * 100);

  protected onScrub(value: string): void {
    this.index.set(Number(value));
  }

  /** Moves the card's light to the pointer (--mx / --my in px). */
  protected spot(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }
}
