package dev.incidentcopilot.incident.model;

/**
 * Where a proposed action stands in the gate. {@code APPROVED} means cleared to run by a
 * person; the console never executes commands itself.
 */
public enum ActionState {
    AWAITING_APPROVAL,
    APPROVED,
    REJECTED,
    BLOCKED
}
