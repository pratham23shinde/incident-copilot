export type Severity = 'SEV1' | 'SEV2' | 'SEV3' | 'SEV4';
export type IncidentStatus = 'investigating' | 'identified' | 'mitigating' | 'resolved';
export type Health = 'healthy' | 'degraded' | 'down';

export interface LogLine {
  id: string;
  ts: string;
  service: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface Citation {
  claim: string;
  logIds: string[];
}

export interface RootCauseSummary {
  confidence: number;
  headline: string;
  body: string;
  citations: Citation[];
  generatedAt: string;
}

export interface TimelineEvent {
  ts: string;
  text: string;
  actor: string;
}

export interface Incident {
  id: string;
  title: string;
  severity: Severity;
  status: IncidentStatus;
  services: string[];
  openedAt: string;
  resolvedAt?: string;
  owner: string;
  impact: string;
  summary: RootCauseSummary;
  logs: LogLine[];
  timeline: TimelineEvent[];
  runbookId: string;
  /** The service the copilot believes started the failure; drives the causal trail. */
  rootCause?: string;
}

export interface ServiceHealth {
  name: string;
  team: string;
  health: Health;
  p99Ms: number;
  errorRate: number;
  trend: number[];
  dependsOn: string[];
}

export interface RunbookStep {
  title: string;
  command?: string;
  note?: string;
}

export interface Runbook {
  id: string;
  title: string;
  scope: string;
  lastReviewed: string;
  steps: RunbookStep[];
}
