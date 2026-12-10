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
      q: 'Why is there no database?',
      a: 'State lives in memory behind one lock. That keeps this build small and easy to read. A production deployment would move the same state into a database behind the same service interface.',
    },
    {
      q: 'Does it work on a phone?',
      a: 'Yes. The menu folds away, the causal trail becomes a list, and each panel stacks in reading order. You can read an incident on a small screen, from bed at 3 a.m. if you need to.',
    },
  ];
}
