import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';
import { IncidentService } from '../../core/incident.service';
import { Severity } from '../../core/models';

type Filter = 'all' | 'active' | Severity;

@Component({
  selector: 'app-feed',
  imports: [RouterLink, DatePipe],
  templateUrl: './feed.html',
  styleUrl: './feed.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Feed {
  protected readonly store = inject(IncidentService);
  protected readonly filter = signal<Filter>('all');
  protected readonly filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'SEV1', label: 'SEV1' },
    { value: 'SEV2', label: 'SEV2' },
    { value: 'SEV3', label: 'SEV3' },
  ];

  protected readonly rows = computed(() => {
    const f = this.filter();
    return this.store.matches().filter((i) => {
      if (f === 'all') return true;
      if (f === 'active') return i.status !== 'resolved';
      return i.severity === f;
    });
  });

  protected count(f: Filter): number {
    const all = this.store.matches();
    if (f === 'all') return all.length;
    if (f === 'active') return all.filter((i) => i.status !== 'resolved').length;
    return all.filter((i) => i.severity === f).length;
  }

  protected sevClass(sev: string): string {
    return 'sev s' + sev.slice(3);
  }

  protected clearAll(): void {
    this.filter.set('all');
    this.store.query.set('');
  }
}
