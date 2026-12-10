import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-controls',
  templateUrl: './controls.html',
  styleUrl: './controls.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Controls {
  protected readonly rows = [
    { t: 'Audit trail', d: 'Every status change is appended to the timeline with who made it and when. Entries are never edited in place.' },
    { t: 'No automatic remediation', d: 'Neither the console nor the service runs a runbook command. You copy it, and you run it.' },
    { t: 'Evidence or silence', d: 'If a claim has no supporting log line, the copilot leaves it out. It says less rather than guess.' },
    { t: 'Resync after a drop', d: 'If the stream disconnects, the console re-reads the full state before it trusts new events again.' },
    { t: 'No outbound calls', d: 'The console talks only to its own incident service. This build makes no calls to third-party hosts.' },
  ];
}
