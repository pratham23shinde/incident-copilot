package dev.incidentcopilot.incident.model;

import java.time.Instant;

/**
 * One line of the approval audit log. {@code event} is one of: proposed, blocked,
 * auto-approved, approved, rejected. Entries are never edited or removed.
 */
public record AuditEntry(
        Instant at,
        String actionId,
        String incidentId,
        String event,
        String actor,
        String detail) {
}
