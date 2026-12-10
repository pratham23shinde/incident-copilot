import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Observable, forkJoin, tap } from 'rxjs';
import { AuditEntry, Incident, IncidentStatus, ProposedAction, Runbook, ServiceHealth, Severity } from './models';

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
  private readonly _actions = signal<ProposedAction[]>([]);
  private readonly _audit = signal<AuditEntry[]>([]);
  /** Every proposed action, newest first. */
  readonly actions = this._actions.asReadonly();
  /** The approval audit log, newest first. */
  readonly audit = this._audit.asReadonly();
  readonly awaitingCount = computed(() => this._actions().filter((a) => a.state === 'AWAITING_APPROVAL').length);
  /** The name of the person at the console. Used to request and decide; remembered between visits. */
  readonly operator = signal(localStorage.getItem("ic.operator") ?? "");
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

  setOperator(name: string): void {
    this.operator.set(name);
    localStorage.setItem("ic.operator", name);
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

  /** Proposes a command against an incident. The gate decides its state; the observable emits that result. */
  propose(
    incidentId: string,
    body: { title: string; command: string; service: string; proposedBy?: string },
  ): Observable<ProposedAction> {
    return this.http
      .post<ProposedAction>(`/api/incidents/${incidentId}/actions`, body)
      .pipe(tap((action) => this.receiveAction(action)));
  }

  /** Approves or rejects an action waiting for a person. The server refuses the requester approving their own action. */
  decide(
    actionId: string,
    verdict: 'approve' | 'reject',
    approver: string,
    reason: string,
  ): Observable<ProposedAction> {
    return this.http
      .post<ProposedAction>(`/api/approvals/${actionId}/${verdict}`, { approver, reason: reason || null })
      .pipe(tap((action) => this.receiveAction(action)));
  }

  private loadSnapshot(): void {
    forkJoin({
      incidents: this.http.get<Incident[]>('/api/incidents'),
      services: this.http.get<ServiceHealth[]>('/api/services'),
      runbooks: this.http.get<Runbook[]>('/api/runbooks'),
      actions: this.http.get<ProposedAction[]>('/api/approvals'),
    }).subscribe({
      next: ({ incidents, services, runbooks, actions }) => {
        this._incidents.set(incidents);
        this._services.set(services);
        this._runbooks.set(runbooks);
        this._actions.set(actions);
        this.loadAudit();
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
    source.addEventListener('incident.updated', (e) => this.receive(this.parse<Incident>(e), false));
    source.addEventListener('action.updated', (e) => this.receiveAction(this.parse<ProposedAction>(e)));

    this.destroyRef.onDestroy(() => source.close());
  }

  private parse<T>(event: Event): T {
    return JSON.parse((event as MessageEvent<string>).data) as T;
  }

  private receiveAction(action: ProposedAction): void {
    this._actions.update((list) =>
      list.some((a) => a.id === action.id)
        ? list.map((a) => (a.id === action.id ? action : a))
        : [action, ...list],
    );
    this.loadAudit();
  }

  private loadAudit(): void {
    this.http.get<AuditEntry[]>('/api/approvals/audit').subscribe((entries) => this._audit.set(entries));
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
