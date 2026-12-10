import { ActionState, Risk } from './models';

/** Words the console shows for the gate's states and risk levels. */
export const STATE_LABEL: Record<ActionState, string> = {
  AWAITING_APPROVAL: 'Awaiting approval',
  APPROVED: 'Cleared',
  REJECTED: 'Rejected',
  BLOCKED: 'Blocked',
};

export const RISK_LABEL: Record<Risk, string> = {
  LOW: 'Low risk',
  MEDIUM: 'Medium risk',
  HIGH: 'High risk',
};
