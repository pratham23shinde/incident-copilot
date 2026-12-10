import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { IncidentService } from '../../../core/incident.service';
import { RISK_LABEL, STATE_LABEL } from '../../../core/gate';
import { Incident, ProposedAction, RunbookStep } from '../../../core/models';
import { ToastService } from '../../../core/toast.service';

/**
 * The approval gate on one incident: what has been proposed, what is waiting for a named
 * person, and a form to propose a command. The gate decides the state; this panel shows it.
 */
@Component({
  selector: 'app-approval-gate',
  imports: [DatePipe],
  templateUrl: './gate.html',
  styleUrl: './gate.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ApprovalGate {
  readonly incident = input.required<Incident>();
  /** The runbook's steps; those with a command can be loaded into the request form. */
  readonly steps = input<RunbookStep[]>([]);

  protected readonly store = inject(IncidentService);
  private readonly toasts = inject(ToastService);

  protected readonly riskLabel = RISK_LABEL;
  protected readonly stateLabel = STATE_LABEL;

  protected readonly actions = computed<ProposedAction[]>(() => {
    const id = this.incident().id;
    const mine = this.store.actions().filter((a) => a.incidentId === id);
    // Waiting actions first, so the decision is the first thing a reader sees.
    return [...mine.filter((a) => a.state === 'AWAITING_APPROVAL'), ...mine.filter((a) => a.state !== 'AWAITING_APPROVAL')];
  });
  protected readonly waiting = computed(() => this.actions().filter((a) => a.state === 'AWAITING_APPROVAL').length);
  protected readonly commandSteps = computed(() => this.steps().filter((s) => !!s.command));

  /** The person at the console. Needed to request and to decide, and never the copilot. */
  protected readonly operator = this.store.operator;
  protected readonly note = signal('');
  protected readonly title = signal('');
  protected readonly command = signal('');
  protected readonly service = signal('');
  protected readonly busy = signal(false);
  protected readonly canAct = computed(() => this.operator().trim().length > 0);

  protected prefill(step: RunbookStep): void {
    const command = step.command ?? '';
    this.title.set(step.title);
    this.command.set(command);
    // Pre-fills the service only when the command names one of this incident's services.
    this.service.set(this.incident().services.find((s) => command.includes(s)) ?? '');
  }

  protected propose(): void {
    const title = this.title().trim();
    const command = this.command().trim();
    const service = this.service().trim();
    if (!title || !command || !service) {
      this.toasts.show('Add a title, a command and the service it touches');
      return;
    }
    this.busy.set(true);
    this.store
      .propose(this.incident().id, {
        title,
        command,
        service,
        proposedBy: this.operator().trim() || undefined,
      })
      .subscribe({
        next: (action) => {
          this.busy.set(false);
          this.title.set('');
          this.command.set('');
          this.service.set('');
          this.toasts.show(this.outcome(action));
        },
        error: (e: unknown) => this.fail(e, 'The gate could not take the request'),
      });
  }

  protected decide(action: ProposedAction, verdict: 'approve' | 'reject'): void {
    const by = this.operator().trim();
    if (!by) return;
    this.store.decide(action.id, verdict, by, this.note().trim()).subscribe({
      next: (updated) => {
        this.note.set('');
        this.toasts.show(`${updated.id} ${updated.state === 'APPROVED' ? 'approved' : 'rejected'} by ${updated.decidedBy}`);
      },
      error: (e: unknown) => this.fail(e, 'The decision was not recorded'),
    });
  }

  private outcome(action: ProposedAction): string {
    if (action.state === 'BLOCKED') return `Blocked: ${action.service} is outside this incident`;
    if (action.state === 'APPROVED') return 'Cleared: low risk and in scope';
    return 'Sent for approval';
  }

  private fail(e: unknown, fallback: string): void {
    this.busy.set(false);
    // The server explains refusals in its problem detail: self-approval, a resolved incident, and so on.
    const detail = e instanceof HttpErrorResponse ? (e.error as { detail?: string } | null)?.detail : undefined;
    this.toasts.show(detail ?? fallback);
  }
}
