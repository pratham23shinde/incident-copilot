import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal, viewChild, ElementRef } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { IncidentService } from './core/incident.service';
import { BrandMark } from './shared/brand-mark';
import { ToastStack } from './shared/toast-stack';
import { Tour } from './shared/tour';

/** Two-key shortcuts: press g, then one of these. */
const G_ROUTES: Record<string, string[]> = {
  c: ['/console'],
  i: ['/incidents'],
  h: ['/health'],
  r: ['/runbooks'],
};

export type Density = 'comfortable' | 'compact';

interface PaletteItem {
  label: string;
  hint: string;
  route: string[];
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe, BrandMark, ToastStack, Tour],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly store = inject(IncidentService);
  private readonly router = inject(Router);
  protected readonly now = signal(new Date());
  /** The homepage is a product page: it renders without the console chrome. */
  private readonly url = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  protected readonly isHome = computed(() => this.url().split(/[?#]/)[0] === '/');
  /** Phone only: whether the navigation list is open under the brand row. */
  protected readonly menuOpen = signal(false);

  /** Row density for every table; remembered between visits. */
  protected readonly density = signal<Density>(
    localStorage.getItem('ic.density') === 'compact' ? 'compact' : 'comfortable',
  );
  protected readonly helpOpen = signal(false);
  protected readonly tourOpen = signal(localStorage.getItem('ic.tour') !== 'done');
  private pendingG = false;
  private gTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly paletteOpen = signal(false);
  protected readonly paletteQuery = signal('');
  protected readonly paletteIndex = signal(0);
  private readonly paletteInput = viewChild<ElementRef<HTMLInputElement>>('paletteInput');

  protected readonly paletteItems = computed<PaletteItem[]>(() => {
    const q = this.paletteQuery().trim().toLowerCase();
    const pages: PaletteItem[] = [
      { label: 'Home', hint: 'Product overview', route: ['/'] },
      { label: 'Command center', hint: 'Overview', route: ['/console'] },
      { label: 'Incidents', hint: 'Live feed', route: ['/incidents'] },
      { label: 'Service health', hint: 'Services and latency', route: ['/health'] },
      { label: 'Runbooks', hint: 'Steps and commands', route: ['/runbooks'] },
      { label: 'Approvals', hint: 'Gate and audit log', route: ['/approvals'] },
    ];
    const incidents: PaletteItem[] = this.store.incidents().map((i) => ({
      label: `${i.id} · ${i.title}`,
      hint: i.severity,
      route: ['/incidents', i.id],
    }));
    const all = [...pages, ...incidents];
    if (!q) return all.slice(0, 8);
    return all.filter((x) => x.label.toLowerCase().includes(q) || x.hint.toLowerCase().includes(q)).slice(0, 8);
  });

  constructor() {
    setInterval(() => this.now.set(new Date()), 1000);
    effect(() => {
      if (this.paletteOpen()) {
        queueMicrotask(() => this.paletteInput()?.nativeElement.focus());
      }
    });
    // The browser tab shows how many incidents need attention, even in the background.
    effect(() => {
      const open = this.store.activeCount();
      if (this.isHome()) return;
      document.title = open > 0 ? `(${open}) Incident Copilot` : 'Incident Copilot';
    });
  }

  protected toggleDensity(): void {
    this.density.update((d) => (d === 'compact' ? 'comfortable' : 'compact'));
    localStorage.setItem('ic.density', this.density());
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.openPalette();
      return;
    }
    if (this.paletteOpen()) {
      if (e.key === 'Escape') this.closePalette();
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        this.paletteIndex.update((i) => Math.min(i + 1, this.paletteItems().length - 1));
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        this.paletteIndex.update((i) => Math.max(i - 1, 0));
      }
      if (e.key === 'Enter') {
        const item = this.paletteItems()[this.paletteIndex()];
        if (item) this.go(item);
      }
      return;
    }
    if (this.helpOpen()) {
      if (e.key === 'Escape' || e.key === '?') this.helpOpen.set(false);
      return;
    }
    if (this.isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;

    if (this.pendingG) {
      this.pendingG = false;
      clearTimeout(this.gTimer);
      const route = G_ROUTES[e.key.toLowerCase()];
      if (route) {
        e.preventDefault();
        this.router.navigate(route);
      }
      return;
    }
    if (e.key === '?') {
      e.preventDefault();
      this.helpOpen.set(true);
    } else if (e.key === 'g') {
      this.pendingG = true;
      this.gTimer = setTimeout(() => (this.pendingG = false), 1200);
    } else if (e.key === 'j' || e.key === 'k') {
      this.moveRow(e.key === 'j' ? 1 : -1, e);
    }
  }

  /** Moves focus between incident rows on the feed, so j and k work like a list. */
  private moveRow(delta: number, e: KeyboardEvent): void {
    if (!this.router.url.startsWith('/incidents')) return;
    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('.table a.title'));
    if (!links.length) return;
    e.preventDefault();
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next = Math.min(links.length - 1, Math.max(0, current < 0 ? 0 : current + delta));
    links[next].focus();
  }

  private isTyping(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));
  }

  protected openPalette(): void {
    this.paletteQuery.set('');
    this.paletteIndex.set(0);
    this.paletteOpen.set(true);
  }

  protected closePalette(): void {
    this.paletteOpen.set(false);
  }

  protected go(item: PaletteItem): void {
    this.closePalette();
    this.router.navigate(item.route);
  }

  protected onQuery(value: string): void {
    this.paletteQuery.set(value);
    this.paletteIndex.set(0);
  }
}
