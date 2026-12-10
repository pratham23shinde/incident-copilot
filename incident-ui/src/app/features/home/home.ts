import { ChangeDetectionStrategy, Component, HostListener, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Bento } from './bento/bento';
import { Replay } from './replay/replay';
import { Architecture } from './architecture/architecture';
import { Faq } from './faq/faq';
import { BrandMark } from '../../shared/brand-mark';
import { Product } from './product/product';
import { Graph3d } from './graph3d/graph3d';
import { Controls } from './controls/controls';
import { SiteFooter } from './site-footer/footer';

interface EvidenceLine {
  id: string;
  ts: string;
  service: string;
  level: 'WARN' | 'ERROR';
  message: string;
}

interface Claim {
  text: string;
  lines: string[];
}

/** Sample lines from the checkout incident, the same ones the console cites. */
const EVIDENCE: EvidenceLine[] = [
  { id: 'l-02', ts: '09:36:51', service: 'checkout-api', level: 'WARN', message: 'request duration exceeded 800ms route=/checkout/confirm' },
  { id: 'l-03', ts: '09:38:17', service: 'postgres-orders', level: 'WARN', message: 'seq scan orders rows=2.1M filter=status' },
  { id: 'l-04', ts: '09:39:02', service: 'postgres-orders', level: 'ERROR', message: 'statement_timeout exceeded after 5000ms query=orders_by_status' },
  { id: 'l-05', ts: '09:40:33', service: 'checkout-api', level: 'ERROR', message: 'connection pool exhausted active=40 waiting=112' },
  { id: 'l-07', ts: '09:47:26', service: 'payments', level: 'WARN', message: 'upstream timeout from checkout-api retries=2' },
];

const CLAIMS: Claim[] = [
  { text: 'postgres-orders logged 2 warning or error lines, first at 09:38:17', lines: ['l-03', 'l-04'] },
  { text: 'checkout-api shows 2 warning or error lines from 09:36:51', lines: ['l-02', 'l-05'] },
  { text: 'payments timeouts follow checkout-api', lines: ['l-07'] },
];

const HEADLINE = ['Incident', 'response,', 'with', 'the', 'log', 'lines', 'that', 'prove', 'it.'];

@Component({
  selector: 'app-home',
  imports: [RouterLink, Bento, Replay, Architecture, Faq, Controls, SiteFooter, BrandMark, Product, Graph3d],
  templateUrl: './home.html',
  styleUrl: './home.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  protected readonly headline = HEADLINE;
  protected readonly claims = CLAIMS;
  protected readonly evidence = EVIDENCE;

  /** Reading progress through the page, 0..1, shown as a hairline at the top. */
  protected readonly progress = signal(0);

  @HostListener('window:scroll')
  protected onScroll(): void {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    this.progress.set(max > 0 ? Math.min(1, window.scrollY / max) : 0);
  }

  protected readonly activeClaim = signal(0);
  protected readonly litLines = computed(() => new Set(CLAIMS[this.activeClaim()].lines));

  protected selectClaim(index: number): void {
    this.activeClaim.set(index);
  }

  /** Moves the light under the pointer: sets --mx / --my in px on the element. */
  protected spot(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }

  /** Camera follow: normalised pointer position (-1..1) drives a small rig tilt. */
  protected tilt(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--rx', ((event.clientX - rect.left) / rect.width * 2 - 1).toFixed(3));
    el.style.setProperty('--ry', ((event.clientY - rect.top) / rect.height * 2 - 1).toFixed(3));
  }

  /** Magnetic primary buttons: they lean a few pixels toward the pointer. */
  protected magnet(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    const dx = (event.clientX - (rect.left + rect.width / 2)) * 0.2;
    const dy = (event.clientY - (rect.top + rect.height / 2)) * 0.25;
    el.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  }

  protected unmagnet(el: HTMLElement): void {
    el.style.transform = '';
  }

  protected rest(el: HTMLElement): void {
    el.style.setProperty('--rx', '0');
    el.style.setProperty('--ry', '0');
  }
}
