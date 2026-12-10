import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { DecimalPipe } from '@angular/common';
import { IncidentService } from '../../core/incident.service';
import { ServiceHealth } from '../../core/models';

/** Fixed positions in a 1000 x 440 canvas, laid out left to right by call depth. */
const POSITIONS: Record<string, { x: number; y: number }> = {
  gateway: { x: 110, y: 200 },
  'checkout-api': { x: 360, y: 200 },
  payments: { x: 610, y: 90 },
  inventory: { x: 610, y: 310 },
  ledger: { x: 860, y: 90 },
  'postgres-orders': { x: 860, y: 310 },
  kafka: { x: 360, y: 400 },
  notifications: { x: 610, y: 400 },
};

/** Canvas size; nodes sit on a four-column grid so every link runs clean. */
const W = 1000;
const H = 470;
const R = 20;

interface Node {
  name: string;
  x: number;
  y: number;
  health: ServiceHealth['health'];
  p99Ms: number;
  errorRate: number;
  team: string;
  inTrail: boolean;
  root: boolean;
}

interface Edge {
  id: string;
  from: string;
  to: string;
  d: string;
  inTrail: boolean;
  health: ServiceHealth['health'];
}

@Component({
  selector: 'app-topology',
  imports: [RouterLink, DecimalPipe],
  templateUrl: './topology.html',
  styleUrl: './topology.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Topology {
  protected readonly store = inject(IncidentService);
  protected readonly viewBox = `0 0 ${W} ${H}`;
  protected readonly radius = R;

  /* Zoom and pan. The canvas is a viewBox; we move a group inside it. */
  protected readonly zoom = signal(1);
  protected readonly panX = signal(0);
  protected readonly panY = signal(0);
  protected readonly transform = computed(() => `translate(${this.panX()} ${this.panY()}) scale(${this.zoom()})`);
  private dragStart: { x: number; y: number; px: number; py: number } | null = null;
  private moved = false;

  protected zoomBy(factor: number, cx = W / 2, cy = H / 2): void {
    const k0 = this.zoom();
    const k1 = Math.min(3, Math.max(0.6, k0 * factor));
    if (k1 === k0) return;
    // Keep the point under (cx, cy) fixed while the scale changes.
    const px = (cx - this.panX()) / k0;
    const py = (cy - this.panY()) / k0;
    this.zoom.set(k1);
    this.panX.set(this.clampX(cx - px * k1, k1));
    this.panY.set(this.clampY(cy - py * k1, k1));
  }

  protected resetView(): void {
    this.zoom.set(1);
    this.panX.set(0);
    this.panY.set(0);
  }

  protected onWheel(e: WheelEvent): void {
    if (!(e.ctrlKey || e.metaKey)) return; // plain wheel keeps scrolling the page
    e.preventDefault();
    this.zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12, this.viewPoint(e).x, this.viewPoint(e).y);
  }

  protected onPointerDown(e: PointerEvent): void {
    this.dragStart = { x: e.clientX, y: e.clientY, px: this.panX(), py: this.panY() };
    this.moved = false;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }

  protected onPointerMove(e: PointerEvent, svg: Element): void {
    if (!this.dragStart) return;
    const dx = e.clientX - this.dragStart.x;
    const dy = e.clientY - this.dragStart.y;
    if (!this.moved && Math.hypot(dx, dy) < 4) return;
    this.moved = true;
    const scale = W / svg.clientWidth;
    this.panX.set(this.clampX(this.dragStart.px + dx * scale, this.zoom()));
    this.panY.set(this.clampY(this.dragStart.py + dy * scale, this.zoom()));
  }

  protected onPointerUp(): void {
    this.dragStart = null;
  }

  /** Clicks that were really drags do not select a node. */
  protected clickNode(name: string, inTrail: boolean): void {
    if (this.moved) {
      this.moved = false;
      return;
    }
    if (inTrail) this.pickService(name);
  }

  private viewPoint(e: WheelEvent): { x: number; y: number } {
    const svg = (e.currentTarget as Element).closest('svg') as SVGSVGElement;
    const r = svg.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }

  private clampX(tx: number, k: number): number {
    return k >= 1 ? Math.min(0, Math.max(W * (1 - k), tx)) : W * (1 - k) / 2;
  }

  private clampY(ty: number, k: number): number {
    return k >= 1 ? Math.min(0, Math.max(H * (1 - k), ty)) : H * (1 - k) / 2;
  }

  /** Where a canvas point ends up on the stage, as percentages. */
  protected toStage(x: number, y: number): { left: number; top: number } {
    const k = this.zoom();
    return { left: ((k * x + this.panX()) / W) * 100, top: ((k * y + this.panY()) / H) * 100 };
  }

  /** Node under the pointer or keyboard focus; its links light up and a card explains it. */
  protected readonly hover = signal<string | null>(null);

  /** The node the card describes: hover wins, otherwise the picked trail service. */
  protected readonly card = computed(() => {
    const name = this.hover() ?? this.selectedService();
    if (!name) return null;
    const n = this.nodes().find((x) => x.name === name);
    if (!n) return null;
    const svc = this.store.services().find((s) => s.name === name);
    const links = this.store.services().filter((s) => s.dependsOn.includes(name)).map((s) => s.name);
    return {
      name,
      team: n.team,
      health: n.health,
      p99Ms: n.p99Ms,
      errorRate: n.errorRate,
      calls: svc?.dependsOn ?? [],
      calledBy: links,
      inTrail: n.inTrail,
      left: this.toStage(n.x, n.y).left,
      top: this.toStage(n.x, n.y).top,
    };
  });

  /** A link is lit when it touches the hovered node. */
  protected isHoverLink(edge: Edge): boolean {
    const h = this.hover();
    return !!h && (edge.from === h || edge.to === h);
  }

  protected dimNode(name: string, inTrail: boolean): boolean {
    const h = this.hover();
    if (h) return name !== h && !this.linked(h, name);
    return !inTrail;
  }

  private linked(a: string, b: string): boolean {
    const svc = this.store.services();
    return (svc.find((s) => s.name === a)?.dependsOn.includes(b) ?? false) || (svc.find((s) => s.name === b)?.dependsOn.includes(a) ?? false);
  }

  /** Open incidents only; the trail follows whichever one the reader picks. */
  protected readonly open = computed(() => this.store.incidents().filter((i) => i.status !== 'resolved'));
  protected readonly pickedId = signal<string | null>(null);
  protected readonly current = computed(() => {
    const id = this.pickedId();
    return this.open().find((i) => i.id === id) ?? this.open()[0];
  });

  /** Services on the trail: the root cause plus everything the incident touches. */
  private readonly trailSet = computed(() => {
    const inc = this.current();
    const set = new Set<string>(inc?.services ?? []);
    if (inc?.rootCause) set.add(inc.rootCause);
    return set;
  });

  protected readonly nodes = computed<Node[]>(() => {
    const trail = this.trailSet();
    const root = this.current()?.rootCause;
    return this.store
      .services()
      .filter((s) => POSITIONS[s.name])
      .map((s: ServiceHealth) => ({
        name: s.name,
        x: POSITIONS[s.name].x,
        y: POSITIONS[s.name].y,
        health: s.health,
        p99Ms: s.p99Ms,
        errorRate: s.errorRate,
        team: s.team,
        inTrail: trail.has(s.name),
        root: s.name === root,
      }));
  });

  protected readonly edges = computed<Edge[]>(() => {
    const byName = new Map(this.nodes().map((n) => [n.name, n]));
    const trail = this.trailSet();
    const out: Edge[] = [];
    for (const n of this.store.services()) {
      const from = byName.get(n.name);
      if (!from) continue;
      for (const dep of n.dependsOn) {
        const to = byName.get(dep);
        if (!to) continue;
        const forward = to.x >= from.x;
        const a = { x: from.x + (forward ? R : -R), y: from.y };
        const b = { x: to.x + (forward ? -R : R), y: to.y };
        const mx = (a.x + b.x) / 2;
        out.push({
          id: `${n.name}>${dep}`,
          from: n.name,
          to: dep,
          d: `M ${a.x} ${a.y} C ${mx} ${a.y}, ${mx} ${b.y}, ${b.x} ${b.y}`,
          inTrail: trail.has(n.name) && trail.has(dep),
          health: n.health === 'down' || to.health === 'down' ? 'down' : n.health === 'degraded' || to.health === 'degraded' ? 'degraded' : 'healthy',
        });
      }
    }
    return out;
  });

  /** One plain sentence describing the trail, shown under the map. */
  protected readonly caption = computed(() => {
    const inc = this.current();
    if (!inc) return 'No open incidents. Every path is quiet.';
    const others = inc.services.filter((s) => s !== inc.rootCause);
    return inc.rootCause
      ? `Root cause ${inc.rootCause}${others.length ? ' · affecting ' + others.join(', ') : ''}`
      : 'Tracing the cause. The copilot has not named a root service yet.';
  });

  /** Phone layout: the same services as a vertical trail, grouped by call depth. */
  protected readonly phoneRows = computed(() => {
    const deps = new Map(this.store.services().map((s) => [s.name, s.dependsOn]));
    const depthLabel = (x: number) => (x < 200 ? 'Edge' : x < 400 ? 'Core' : x < 650 ? 'Services' : 'Data');
    return [...this.nodes()]
      .sort((a, b) => a.x - b.x || a.y - b.y)
      .map((n) => ({
        name: n.name,
        team: n.team,
        health: n.health,
        p99Ms: n.p99Ms,
        inTrail: n.inTrail,
        root: n.root,
        depth: depthLabel(n.x),
        calls: deps.get(n.name) ?? [],
      }));
  });

  /** A service picked on the trail; its evidence opens beneath the map. */
  protected readonly selectedService = signal<string | null>(null);

  /** Log lines and copilot claims that point at the picked service. */
  protected readonly evidence = computed(() => {
    const inc = this.current();
    const svc = this.selectedService();
    if (!inc || !svc) return null;
    const logs = inc.logs.filter((l) => l.service === svc);
    const ids = new Set(logs.map((l) => l.id));
    const claims = inc.summary.citations.filter((c) => c.logIds.some((id) => ids.has(id)));
    return { service: svc, logs, claims, incidentId: inc.id };
  });

  protected select(id: string): void {
    this.pickedId.set(id);
    this.selectedService.set(null);
  }

  protected pickService(name: string): void {
    this.selectedService.set(this.selectedService() === name ? null : name);
  }
}
