import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ToastService } from '../core/toast.service';

@Component({
  selector: 'app-toast-stack',
  template: `
    <div class="stack" role="status" aria-live="polite">
      @for (t of toasts.toasts(); track t.id) {
        <div class="toast enter" style="--i: 0">
          <span class="dot" aria-hidden="true"></span>
          <span class="msg">{{ t.message }}</span>
          @if (t.action; as a) {
            <button type="button" class="act" (click)="toasts.run(t)">{{ a.label }}</button>
          }
          <button type="button" class="x" aria-label="Dismiss" (click)="toasts.dismiss(t.id)">×</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .stack { position: fixed; right: 20px; bottom: 20px; z-index: 60; display: grid; gap: 10px; width: min(380px, calc(100vw - 40px)); }
    .toast {
      display: flex; align-items: center; gap: 12px; padding: 12px 12px 12px 16px;
      border-radius: 12px; background: #17171b; color: var(--ink);
      box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1), 0 24px 60px -20px rgba(0,0,0,0.85);
      font-size: 14px;
    }
    .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent); flex: none; box-shadow: 0 0 10px rgba(255,122,69,0.8); }
    .msg { flex: 1; min-width: 0; }
    .act {
      height: 30px; padding: 0 12px; border: 0; border-radius: 8px; cursor: pointer;
      background: var(--ink); color: #0a0a0b; font: 600 13px var(--sans);
      transition: transform 0.15s var(--ease);
    }
    .act:hover { transform: translateY(-1px); }
    .act:active { transform: scale(0.97); }
    .x { border: 0; background: transparent; color: var(--ink-3); font-size: 18px; line-height: 1; cursor: pointer; padding: 4px 6px; border-radius: 6px; }
    .x:hover { color: var(--ink); background: rgba(255,255,255,0.06); }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ToastStack {
  protected readonly toasts = inject(ToastService);
}
