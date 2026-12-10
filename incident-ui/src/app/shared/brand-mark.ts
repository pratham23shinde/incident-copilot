import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The Incident Copilot mark: three nodes on a trail, the last one lit. It is the
 * causal trail in miniature, so the logo and the product say the same thing.
 */
@Component({
  selector: 'app-brand-mark',
  template: `
    <svg [attr.width]="size()" [attr.height]="size()" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="32" height="32" rx="8" fill="var(--ink)" />
      <path d="M8.5 22 L16 11 L23.5 22" fill="none" stroke="#0a0a0b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      <circle cx="8.5" cy="22" r="3" fill="var(--ink)" stroke="#0a0a0b" stroke-width="2" />
      <circle cx="16" cy="11" r="3" fill="var(--ink)" stroke="#0a0a0b" stroke-width="2" />
      <circle cx="23.5" cy="22" r="3.6" fill="var(--accent)" stroke="#0a0a0b" stroke-width="2" />
    </svg>
  `,
  styles: [':host { display: inline-block; line-height: 0; flex: none; }'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrandMark {
  readonly size = input(30);
}
