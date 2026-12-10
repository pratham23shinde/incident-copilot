import { ChangeDetectionStrategy, Component, ElementRef, viewChild } from '@angular/core';
import { Flow3d } from '../flow3d/flow3d';

@Component({
  selector: 'app-product',
  imports: [Flow3d],
  templateUrl: './product.html',
  styleUrl: './product.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Product {
  private readonly frame = viewChild.required<ElementRef<HTMLElement>>('frame');

  /** Moves the frame's light to the pointer (--mx / --my in px). */
  protected spot(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }
}
