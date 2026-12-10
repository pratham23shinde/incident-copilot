package dev.incidentcopilot.incident.model;

import java.time.Instant;

/**
 * A command someone wants run against an incident. Immutable, like {@link Incident}: every
 * decision returns a new record. {@code reason} holds the policy's note or the approver's.
 */
public record ProposedAction(
        String id,
        String incidentId,
        String title,
        String command,
        String service,
        Risk risk,
        ActionState state,
        String proposedBy,
        Instant proposedAt,
        String decidedBy,
        Instant decidedAt,
        String reason) {

    public ProposedAction decide(ActionState next, String by, Instant at, String note) {
        return new ProposedAction(id, incidentId, title, command, service, risk, next,
                proposedBy, proposedAt, by, at, note);
    }
}
