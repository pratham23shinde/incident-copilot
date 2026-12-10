import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-faq',
  templateUrl: './faq.html',
  styleUrl: './faq.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Faq {
  protected readonly items = [
    {
      q: 'Does the copilot run commands?',
      a: 'No. Runbook commands are shown exactly as written, with a copy button. You run them yourself, after the incident commander agrees.',
    },
    {
      q: 'Where do the summaries come from?',
      a: 'From the log lines on the incident. A rule reads them in order and writes a claim only when a line supports it. Each claim links to its lines, and the confidence score is a fixed formula you can read.',
    },
    {
      q: 'Is this connected to real alerts?',
      a: 'Not in this build. Alerts and logs are simulated. The incident service has one seam for a real source, and the console does not need to change when you add one.',
    },
    {
      q: 'Does it work on a phone?',
      a: 'Yes. The menu folds away, the causal trail becomes a list, and each panel stacks in reading order. Incidents stay readable on a small screen during a page.',
    },
  ];
}
