import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { forkJoin } from 'rxjs';
import { Incident, IncidentStatus, Runbook, ServiceHealth, Severity } from './models';

const SEVERITY_RANK: Record<Severity, number> = { SEV1: 1, SEV2: 2, SEV3: 3, SEV4: 4 };

/**
 * Console state, fed by the Spring incident service: one snapshot over HTTP on load,
 * then live changes over Server-Sent Events. Components read signals and never touch the wire.
 */
@Injectable({ providedIn: 'root' })
export class IncidentService {
  private readonly http = inject(HttpClient);
  private readonly destroyRef = inject(DestroyRef);

  private readonly _incidents = signal<Incident[]>([]);
  private readonly _services = signal<ServiceHealth[]>([]);
  private readonly _runbooks = signal<Runbook[]>([]);
  readonly runbooks = this._runbooks.asReadonly();
  readonly connected = signal(false);
  /** False until the first connection opens, so startup reads as Connecting, not as a failure. */
  readonly hasConnected = signal(false);
  readonly lastEventAt = signal<Date | null>(null);
  readonly newIds = signal<ReadonlySet<string>>(new Set());

  /** True until the first snapshot arrives; screens show skeletons meanwhile. */
  readonly loading = signal(true);

  readonly incidents = computed(() =>
    [...this._incidents()].sort(
      (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || b.openedAt.localeCompare(a.openedAt),
    ),
  );
  readonly services = computed(() => this._services());
  /** Global search text from the top bar; the feed filters on it. */
  readonly query = signal('');
  readonly matches = computed(() => {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.incidents();
    return this.incidents().filter(
      (i) =>
        i.id.toLowerCase().includes(q) ||
        i.title.toLowerCase().includes(q) ||
        i.services.some((s) => s.includes(q)),
    );
  });
  readonly activeCount = computed(() => this._incidents().filter((i) => i.status !== 'resolved').length);
  readonly degradedCount = computed(() => this._services().filter((s) => s.health !== 'healthy').length);

  constructor() {
    this.loadSnapshot();
    this.connectStream();
  }

  incident(id: string): Incident | undefined {
    return this._incidents().find((i) => i.id === id);
  }

  runbook(id: string): Runbook | undefined {
    return this._runbooks().find((r) => r.id === id);
  }

  /** Moves an incident to a new status; the backend records it on the timeline. */
  setStatus(id: string, status: IncidentStatus, label: string): void {
    this.http.post<Incident>(`/api/incidents/${id}/status`, { status, label }).subscribe({
      next: (incident) => this.receive(incident, false),
      error: () => this.loadSnapshot(),
    });
  }

  private loadSnapshot(): void {
    forkJoin({
      incidents: this.http.get<Incident[]>('/api/incidents'),
      services: this.http.get<ServiceHealth[]>('/api/services'),
      runbooks: this.http.get<Runbook[]>('/api/runbooks'),
    }).subscribe({
      next: ({ incidents, services, runbooks }) => {
        this._incidents.set(incidents);
        this._services.set(services);
        this._runbooks.set(runbooks);
        this.loading.set(false);
      },
      error: () => {
        this.connected.set(false);
        this.loading.set(false);
      },
    });
  }

  private connectStream(): void {
    const source = new EventSource('/api/incidents/stream');
    let hasConnected = false;

    source.onopen = () => {
      // The server does not replay missed events, so re-read the snapshot after a drop.
      if (hasConnected) this.loadSnapshot();
      hasConnected = true;
      this.hasConnected.set(true);
      this.connected.set(true);
    };
    source.onerror = () => this.connected.set(false); // EventSource retries on its own

    source.addEventListener('incident.created', (e) => this.receive(this.parse(e), true));
    source.addEventListener('incident.updated', (e) => this.receive(this.parse(e), false));

    this.destroyRef.onDestroy(() => source.close());
  }

  private parse(event: Event): Incident {
    return JSON.parse((event as MessageEvent<string>).data) as Incident;
  }

  private receive(incident: Incident, isNew: boolean): void {
    this._incidents.update((list) =>
      list.some((i) => i.id === incident.id)
        ? list.map((i) => (i.id === incident.id ? incident : i))
        : [incident, ...list],
    );
    this.lastEventAt.set(new Date());
    if (isNew) {
      this.newIds.update((s) => new Set([...s, incident.id]));
      setTimeout(() => this.newIds.update((s) => new Set([...s].filter((x) => x !== incident.id))), 4000);
    }
  }
}
