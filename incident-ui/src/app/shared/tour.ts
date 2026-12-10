import { ChangeDetectionStrategy, Component, output, signal } from '@angular/core';

const STEPS = [
  { title: 'Start with the command center', body: 'It shows what needs you right now, and which services are at risk.' },
  { title: 'Watch the feed live', body: 'New incidents arrive without a refresh. Press g then i at any time to open it.' },
  { title: 'Jump anywhere', body: 'Press Ctrl K to reach any page or incident. Press ? to see every shortcut.' },
];

/** A three-step first-visit tour. Dismissed once, never shown again. */
@Component({
  selector: 'app-tour',
  template: `
    <aside class="tour enter" style="--i: 0" aria-label="Quick tour">
      <div class="top">
        <span class="mono">{{ step() + 1 }} / {{ steps.length }}</span>
        <button type="button" class="skip" (click)="finish()">Skip</button>
      </div>
      <h2>{{ steps[step()].title }}</h2>
      <p>{{ steps[step()].body }}</p>
      <div class="row">
        <span class="bars" aria-hidden="true">
          @for (s of steps; track $index) { <i [class.on]="$index <= step()"></i> }
        </span>
        <button type="button" class="next" (click)="next()">{{ step() === steps.length - 1 ? 'Got it' : 'Next' }}</button>
      </div>
    </aside>
  `,
  styles: [`
    .tour {
      position: fixed; left: 20px; bottom: 20px; z-index: 55; width: min(340px, calc(100vw - 40px));
      padding: 20px; border-radius: 14px; background: #141418; color: var(--ink);
      box-shadow: inset 0 0 0 1px rgba(255,122,69,0.35), 0 30px 70px -24px rgba(0,0,0,0.9);
    }
    .top { display: flex; justify-content: space-between; align-items: center; color: var(--ink-3); font-size: 12px; }
    .skip { border: 0; background: transparent; color: var(--ink-3); cursor: pointer; font: 13px var(--sans); padding: 4px 6px; border-radius: 6px; }
    .skip:hover { color: var(--ink); }
    h2 { margin: 12px 0 8px; font: 600 19px/1.25 var(--display); letter-spacing: -0.01em; }
    p { margin: 0; color: var(--ink-2); font-size: 14px; line-height: 1.55; }
    .row { display: flex; justify-content: space-between; align-items: center; margin-top: 18px; }
    .bars { display: flex; gap: 6px; }
    .bars i { width: 22px; height: 3px; border-radius: 3px; background: rgba(255,255,255,0.12); transition: background-color 0.3s var(--ease); }
    .bars i.on { background: var(--accent); }
    .next { height: 34px; padding: 0 14px; border: 0; border-radius: 8px; cursor: pointer; background: var(--ink); color: #0a0a0b; font: 600 13px var(--sans); transition: transform 0.15s var(--ease); }
    .next:hover { transform: translateY(-1px); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Tour {
  readonly done = output<void>();
  protected readonly steps = STEPS;
  protected readonly step = signal(0);

  protected next(): void {
    if (this.step() < STEPS.length - 1) this.step.update((s) => s + 1);
    else this.finish();
  }

  protected finish(): void {
    localStorage.setItem('ic.tour', 'done');
    this.done.emit();
  }
}
