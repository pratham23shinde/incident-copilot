import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-bento',
  imports: [RouterLink],
  templateUrl: './bento.html',
  styleUrl: './bento.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Bento {
  /** Moves the tile's light to the pointer (--mx / --my in px). */
  protected spot(el: HTMLElement, event: PointerEvent): void {
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    el.style.setProperty('--my', `${event.clientY - rect.top}px`);
  }
}
