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

/** How much harm a command can do; set by the gate from the command text. */
export type Risk = 'LOW' | 'MEDIUM' | 'HIGH';
export type ActionState = 'AWAITING_APPROVAL' | 'APPROVED' | 'REJECTED' | 'BLOCKED';

/** A command proposed against an incident. APPROVED means cleared to run by a person; nothing is executed here. */
export interface ProposedAction {
  id: string;
  incidentId: string;
  title: string;
  command: string;
  service: string;
  risk: Risk;
  state: ActionState;
  proposedBy: string;
  proposedAt: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
  reason?: string | null;
}

/** One line of the approval audit log. */
export interface AuditEntry {
  at: string;
  actionId: string;
  incidentId: string;
  event: 'proposed' | 'blocked' | 'auto-approved' | 'approved' | 'rejected';
  actor: string;
  detail: string;
}
