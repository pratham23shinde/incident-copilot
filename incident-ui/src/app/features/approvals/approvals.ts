import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IncidentService } from '../../core/incident.service';
import { RISK_LABEL, STATE_LABEL } from '../../core/gate';
import { ActionState, ProposedAction } from '../../core/models';

type Filter = 'all' | ActionState;

/** Every proposed action across incidents, and the audit log behind each decision. */
@Component({
  selector: 'app-approvals',
  imports: [DatePipe, RouterLink],
  templateUrl: './approvals.html',
  styleUrl: './approvals.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Approvals {
  protected readonly store = inject(IncidentService);
  protected readonly riskLabel = RISK_LABEL;
  protected readonly stateLabel = STATE_LABEL;
  protected readonly filter = signal<Filter>('all');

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
}
