import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { IncidentService } from '../../core/incident.service';
import { Health as HealthState, ServiceHealth } from '../../core/models';

type Filter = 'all' | HealthState;

const P99_THRESHOLD_MS = 800;

interface ChartPoint {
  x: number;
  y: number;
  value: number;
  label: string;
}

@Component({
  selector: 'app-health',
  imports: [DecimalPipe],
  templateUrl: './health.html',
  styleUrl: './health.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Health {
  protected readonly store = inject(IncidentService);
  protected readonly threshold = P99_THRESHOLD_MS;

  protected readonly filter = signal<Filter>('all');
  protected readonly filters: { value: Filter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'down', label: 'Down' },
    { value: 'degraded', label: 'Degraded' },
    { value: 'healthy', label: 'Healthy' },
  ];

  protected readonly rows = computed(() => {
    const q = this.store.query().trim().toLowerCase();
    const f = this.filter();
    return this.store
      .services()
      .filter((s) => f === 'all' || s.health === f)
      .filter((s) => !q || s.name.includes(q) || s.team.toLowerCase().includes(q));
  });

  /** The row the reader is looking at; the chart follows it. */
  protected readonly selectedName = signal<string | null>(null);
  protected readonly selected = computed<ServiceHealth | undefined>(() => {
    const all = this.store.services();
    const name = this.selectedName();
    return name ? all.find((s) => s.name === name) : (this.rows()[0] ?? all[0]);
  });

  protected readonly counts = computed(() => {
    const s = this.store.services();
    return {
      down: s.filter((x) => x.health === 'down').length,
      degraded: s.filter((x) => x.health === 'degraded').length,
      healthy: s.filter((x) => x.health === 'healthy').length,
    };
  });

  /** Dependents: which services rely on the selected one. */
  protected readonly dependents = computed(() => {
    const sel = this.selected();
    if (!sel) return [];
    return this.store.services().filter((s) => s.dependsOn.includes(sel.name));
  });

  protected readonly chart = computed(() => {
    const sel = this.selected();
    if (!sel) return null;
    const values = sel.trend;
    const max = Math.max(...values, P99_THRESHOLD_MS) * 1.12;
    const w = 640;
    const h = 220;
    const pad = { t: 16, r: 16, b: 28, l: 48 };
    const innerW = w - pad.l - pad.r;
    const innerH = h - pad.t - pad.b;
    const points: ChartPoint[] = values.map((v, i) => ({
      x: pad.l + (i / (values.length - 1)) * innerW,
      y: pad.t + innerH - (v / max) * innerH,
      value: v,
      label: `${(values.length - 1 - i) * 5} min ago`,
    }));
    const line = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const area = `${pad.l},${pad.t + innerH} ${line} ${pad.l + innerW},${pad.t + innerH}`;
    const thresholdY = pad.t + innerH - (P99_THRESHOLD_MS / max) * innerH;
    const ticks = [0, 0.5, 1].map((t) => ({
      y: pad.t + innerH - t * innerH,
      label: Math.round(t * max),
    }));
    // Labels are HTML, positioned as percentages, so they stay readable at any width.
    const pct = (v: number, total: number) => (v / total) * 100;
    return {
      w,
      h,
      pad,
      points,
      line,
      area,
      thresholdY,
      last: points[points.length - 1],
      tickLabels: ticks.map((t) => ({ top: pct(t.y, h), text: t.label })),
      thresholdTop: pct(thresholdY, h),
      thresholdLeft: pct(w - pad.r, w),
      lastLeft: pct(points[points.length - 1].x, w),
      lastTop: pct(points[points.length - 1].y, h),
      axisLeft: pct(pad.l, w),
      tickLeft: pct(pad.l, w),
    };
  });

  /** Sparkline points for a 120x28 box. */
  protected sparkPoints(values: number[]): string {
    const max = Math.max(...values, 1);
    const step = 120 / (values.length - 1);
    return values.map((v, i) => `${(i * step).toFixed(1)},${(27 - (v / max) * 25).toFixed(1)}`).join(' ');
  }

  protected trendUp(s: ServiceHealth): boolean {
    return s.trend[s.trend.length - 1] > s.trend[0] * 1.2;
  }

  protected select(name: string): void {
    this.selectedName.set(name);
  }

  protected stateSummary(s: ServiceHealth): string {
    if (s.health === 'down') return 'No successful responses in the last window.';
    if (s.health === 'healthy') return 'Within the normal range on latency and errors.';
    if (s.errorRate >= 1) return `${s.errorRate.toFixed(1)}% of requests are failing.`;
    if (s.p99Ms > P99_THRESHOLD_MS) return `p99 of ${s.p99Ms} ms is above the ${P99_THRESHOLD_MS} ms threshold.`;
    return 'Latency is climbing from its baseline.';
  }
}
