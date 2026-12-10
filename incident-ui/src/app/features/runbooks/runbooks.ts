import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IncidentService } from '../../core/incident.service';
import { Incident, Runbook } from '../../core/models';

/** A runbook not reviewed for this many days is flagged as stale. */
const STALE_AFTER_DAYS = 90;

@Component({
  selector: 'app-runbooks',
  imports: [RouterLink],
  templateUrl: './runbooks.html',
  styleUrl: './runbooks.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Runbooks {
  protected readonly store = inject(IncidentService);
  /** Empty until the user picks one; `selected` then falls back to the first runbook. */
  protected readonly selectedId = signal<string>('');
  protected readonly copiedStep = signal<number | null>(null);

  protected readonly list = computed(() => {
    const q = this.store.query().trim().toLowerCase();
    return this.store.runbooks().filter(
      (r) => !q || r.title.toLowerCase().includes(q) || r.scope.toLowerCase().includes(q),
    );
  });

  protected readonly selected = computed<Runbook | undefined>(() =>
    this.store.runbook(this.selectedId()) ?? this.list()[0],
  );

  /** Open incidents whose recommended runbook is the selected one. */
  protected readonly inUse = computed<Incident[]>(() => {
    const rb = this.selected();
    if (!rb) return [];
    return this.store.incidents().filter((i) => i.runbookId === rb.id && i.status !== 'resolved');
  });

  protected readonly staleCount = computed(() => this.store.runbooks().filter((r) => this.isStale(r)).length);

  protected isStale(r: Runbook): boolean {
    const days = (Date.now() - new Date(r.lastReviewed).getTime()) / 86400000;
    return days > STALE_AFTER_DAYS;
  }

  protected daysSince(r: Runbook): number {
    return Math.floor((Date.now() - new Date(r.lastReviewed).getTime()) / 86400000);
  }

  protected services(scope: string): string[] {
    return scope.split(',').map((s) => s.trim());
  }

  protected select(id: string): void {
    this.selectedId.set(id);
    this.copiedStep.set(null);
  }

  protected async copy(command: string, index: number): Promise<void> {
    try {
      await navigator.clipboard.writeText(command);
      this.copiedStep.set(index);
      setTimeout(() => this.copiedStep.set(null), 1600);
    } catch {
      // Clipboard is blocked in some browsers; the command stays visible to copy by hand.
      this.copiedStep.set(null);
    }
  }
}
