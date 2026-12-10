import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe, DecimalPipe } from '@angular/common';
import { IncidentService } from '../../core/incident.service';
import { countUp } from '../../core/count-up';
import { Topology } from './topology';

@Component({
  selector: 'app-overview',
  imports: [RouterLink, DatePipe, DecimalPipe, Topology],
  templateUrl: './overview.html',
  styleUrl: './overview.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Overview {
  protected readonly store = inject(IncidentService);

  protected readonly openSev1 = computed(() => this.store.incidents().filter((i) => i.severity === 'SEV1' && i.status !== 'resolved').length);
  protected readonly serviceUp = computed(() => {
    const s = this.store.services();
    return Math.round((s.filter((x) => x.health === 'healthy').length / s.length) * 100);
  });
  protected readonly recent = computed(() => this.store.incidents().slice(0, 5));
  protected readonly summariesReady = computed(() => this.store.incidents().filter((i) => i.summary.confidence > 0).length);

  /** Numbers ease up from zero once the first snapshot lands. */
  protected readonly activeAnim = countUp(() => this.store.activeCount(), () => !this.store.loading());
  protected readonly healthAnim = countUp(() => this.serviceUp(), () => !this.store.loading());
  protected readonly openedAnim = countUp(() => this.store.incidents().length, () => !this.store.loading());
  protected readonly readyAnim = countUp(() => this.summariesReady(), () => !this.store.loading());

  /** Open incidents split by severity, for the stacked bar in the first tile. */
  protected readonly sevSplit = computed(() => {
    const open = this.store.incidents().filter((i) => i.status !== 'resolved');
    const total = Math.max(open.length, 1);
    return (['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const).map((s) => {
      const n = open.filter((i) => i.severity === s).length;
      return { sev: s, n, pct: (n / total) * 100 };
    });
  });

  /** One segment per service, coloured by its real state. */
  protected readonly svcSegments = computed(() => this.store.services().map((s) => ({ name: s.name, health: s.health })));

  protected sevClass(sev: string): string {
    return 'sev s' + sev.slice(3);
  }
}
