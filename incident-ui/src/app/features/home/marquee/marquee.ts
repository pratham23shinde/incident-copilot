import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

const ITEMS = [
  'Live stream over SSE',
  'Cited root-cause summaries',
  'Causal trail',
  'Runbooks with checks',
  'Audit timeline',
  'Ctrl K everywhere',
  'Phone-ready console',
  'Evidence or silence',
];

@Component({
  selector: 'app-marquee',
  templateUrl: './marquee.html',
  styleUrl: './marquee.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Marquee {
  protected readonly items = [...ITEMS, ...ITEMS];
  protected readonly paused = signal(false);

  protected toggle(): void {
    this.paused.update((p) => !p);
  }
}
