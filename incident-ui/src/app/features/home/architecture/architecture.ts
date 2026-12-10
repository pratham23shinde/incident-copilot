import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-architecture',
  templateUrl: './architecture.html',
  styleUrl: './architecture.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Architecture {
  /** Moves the diagram's light to the pointer (--mx / --my in px). */
  protected spot(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }
}
