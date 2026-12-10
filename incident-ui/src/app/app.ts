import { ChangeDetectionStrategy, Component, HostListener, computed, effect, inject, signal, viewChild, ElementRef } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { filter, map } from 'rxjs';
import { IncidentService } from './core/incident.service';

interface PaletteItem {
  label: string;
  hint: string;
  route: string[];
}

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, DatePipe],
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
  }

  @HostListener('document:keydown', ['$event'])
  protected onKey(e: KeyboardEvent): void {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      this.openPalette();
      return;
    }
    if (!this.paletteOpen()) return;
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
