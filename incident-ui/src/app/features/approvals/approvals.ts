import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IncidentService } from '../../core/incident.service';
import { RISK_LABEL, STATE_LABEL } from '../../core/gate';
import { ActionState, ProposedAction } from '../../core/models';
import { ToastService } from '../../core/toast.service';

type Filter = 'all' | ActionState;

/** Every proposed action across incidents, the decisions on them, and the audit log behind each one. */
@Component({
  selector: 'app-approvals',
  imports: [DatePipe, RouterLink],
  templateUrl: './approvals.html',
  styleUrl: './approvals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Approvals {
  protected readonly store = inject(IncidentService);
  private readonly toasts = inject(ToastService);
  protected readonly riskLabel = RISK_LABEL;
  protected readonly stateLabel = STATE_LABEL;
  protected readonly filter = signal<Filter>('all');
  /** The approver's name is shared with the incident gate card. */
  protected readonly operator = this.store.operator;
  protected readonly note = signal('');
  protected readonly canAct = computed(() => this.operator().trim().length > 0);

  protected readonly tiles = computed<{ value: Filter; label: string; count: number }[]>(() => {
    const all = this.store.actions();
    const count = (s: ActionState) => all.filter((a) => a.state === s).length;
    return [
      { value: 'all', label: 'All', count: all.length },
      { value: 'AWAITING_APPROVAL', label: 'Awaiting', count: count('AWAITING_APPROVAL') },
      { value: 'APPROVED', label: 'Cleared', count: count('APPROVED') },
      { value: 'REJECTED', label: 'Rejected', count: count('REJECTED') },
      { value: 'BLOCKED', label: 'Blocked', count: count('BLOCKED') },
    ];
  });

  protected readonly actions = computed<ProposedAction[]>(() => {
    const f = this.filter();
    return f === 'all' ? this.store.actions() : this.store.actions().filter((a) => a.state === f);
  });

  protected select(value: Filter): void {
    this.filter.set(value);
  }

  protected title(incidentId: string): string {
    return this.store.incident(incidentId)?.title ?? '';
  }

  protected decide(action: ProposedAction, verdict: 'approve' | 'reject'): void {
    const by = this.operator().trim();
    if (!by) return;
    this.store.decide(action.id, verdict, by, this.note().trim()).subscribe({
      next: (updated) => {
        this.note.set('');
        this.toasts.show(`${updated.id} ${updated.state === 'APPROVED' ? 'approved' : 'rejected'} by ${updated.decidedBy}`);
      },
      error: (e: unknown) => {
        // The server explains refusals in its problem detail, such as the requester approving their own action.
        const detail = e instanceof HttpErrorResponse ? (e.error as { detail?: string } | null)?.detail : undefined;
        this.toasts.show(detail ?? 'The decision was not recorded');
      },
    });
  }
}
