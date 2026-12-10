package dev.incidentcopilot.incident.model;

/** How much harm a command can do if it is run wrong. Set by {@code ApprovalPolicy}, not by the requester. */
public enum Risk {
    LOW,
    MEDIUM,
    HIGH
}
