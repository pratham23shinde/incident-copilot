import { ToastService } from '../../core/toast.service';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { IncidentService } from '../../core/incident.service';
import { Citation, IncidentStatus, LogLine, Severity } from '../../core/models';
import { ApprovalGate } from './gate/gate';

type LevelFilter = 'ALL' | 'ERROR' | 'WARN' | 'INFO';

const NEXT_STATUS: Record<IncidentStatus, { to: IncidentStatus; label: string; text: string } | null> = {
  investigating: { to: 'identified', label: 'Mark identified', text: 'Cause identified' },
  identified: { to: 'mitigating', label: 'Start mitigation', text: 'Mitigation started' },
  mitigating: { to: 'resolved', label: 'Resolve', text: 'Incident resolved' },
  resolved: null,
};

@Component({
  selector: 'app-detail',
  imports: [RouterLink, DatePipe, DecimalPipe, ApprovalGate],
  templateUrl: './detail.html',
  styleUrl: './detail.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Detail {
  /** Bound from the :id route segment (withComponentInputBinding). */
  readonly id = input.required<string>();
  private readonly store = inject(IncidentService);
  private readonly toasts = inject(ToastService);

  protected readonly incident = computed(() => this.store.incident(this.id()));
  protected readonly runbook = computed(() => {
    const inc = this.incident();
    return inc ? this.store.runbook(inc.runbookId) : undefined;
  });
  protected readonly services = computed(() => {
    const inc = this.incident();
    if (!inc) return [];
    return this.store.services().filter((s) => inc.services.includes(s.name));
  });

  /** Evidence controls. */
  protected readonly picked = signal<Citation | null>(null);
  protected readonly pickedIds = computed(() => new Set(this.picked()?.logIds ?? []));
  protected readonly level = signal<LevelFilter>('ALL');
  protected readonly visibleLogs = computed<LogLine[]>(() => {
    const inc = this.incident();
    if (!inc) return [];
    const lvl = this.level();
    return lvl === 'ALL' ? inc.logs : inc.logs.filter((l) => l.level === lvl);
  });
  protected readonly citedCount = computed(() => {
    const inc = this.incident();
    if (!inc) return 0;
    const ids = new Set(inc.summary.citations.flatMap((c) => c.logIds));
    return inc.logs.filter((l) => ids.has(l.id)).length;
  });

  /** Runbook progress, kept per step index. */
  protected readonly done = signal<ReadonlySet<number>>(new Set());
  protected readonly progress = computed(() => {
    const total = this.runbook()?.steps.length ?? 0;
    return total ? Math.round((this.done().size / total) * 100) : 0;
  });

  /** Elapsed time ticks once a second while the incident is open. */
  protected readonly now = signal(Date.now());
  /** Set when the reader resolves the incident in this session; freezes the timer. */
  protected readonly resolvedAt = signal<number>(0);

  protected readonly next = computed(() => {
    const inc = this.incident();
    return inc ? NEXT_STATUS[inc.status] : null;
  });

  constructor() {
    const timer = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }

  protected elapsed(openedAt: string, resolved: boolean): string {
    const inc = this.incident();
    // Prefer the backend's resolution time so a reload shows the same duration.
    const resolvedMs = inc?.resolvedAt ? Date.parse(inc.resolvedAt) : this.resolvedAt();
    const end = resolved ? resolvedMs : this.now();
    const ms = Math.max(0, end - new Date(openedAt).getTime());
    const m = Math.floor(ms / 60000);
    const h = Math.floor(m / 60);
    const pad = (n: number) => String(n).padStart(2, '0');
    return h > 0 ? `${h}h ${pad(m % 60)}m` : `${m}m ${pad(Math.floor((ms / 1000) % 60))}s`;
  }

  protected pick(c: Citation): void {
    this.picked.set(this.picked() === c ? null : c);
  }

  protected advance(): void {
    const inc = this.incident();
    const step = this.next();
    if (!inc || !step) return;
    const previous = inc.status;
    if (step.to === 'resolved') this.resolvedAt.set(Date.now());
    this.store.setStatus(inc.id, step.to, step.text);
    this.toasts.show(`${inc.id} moved to ${step.to}`, {
      label: 'Undo',
      run: () => {
        this.store.setStatus(inc.id, previous, `Reverted to ${previous}`);
        this.resolvedAt.set(0);
      },
    });
  }

  protected toggleStep(i: number): void {
    const s = new Set(this.done());
    if (s.has(i)) {
      s.delete(i);
    } else {
      s.add(i);
    }
    this.done.set(s);
  }

  protected sevClass(sev: Severity): string {
    return 'sev s' + sev.slice(3);
  }
}
