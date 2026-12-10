package dev.incidentcopilot.incident.approval;

import dev.incidentcopilot.incident.model.ActionState;
import dev.incidentcopilot.incident.model.AuditEntry;
import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.model.ProposedAction;
import dev.incidentcopilot.incident.model.Risk;
import dev.incidentcopilot.incident.service.IncidentService;
import dev.incidentcopilot.incident.stream.IncidentEvents;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * The approval gate. Proposed commands are checked against {@link ApprovalPolicy}, every
 * outcome is written to the incident timeline, and every step lands in an append-only audit
 * log. Nothing here executes a command: "approved" means a person may run it.
 */
@Service
public class ApprovalService {

    /** The copilot can propose actions but can never approve them. */
    public static final String COPILOT = "copilot";
    private static final String POLICY = "policy";

    /** A request to run a command against one incident. {@code proposedBy} defaults to "You". */
    public record Proposal(String title, String command, String service, String proposedBy) {
    }

    private final Map<String, ProposedAction> actions = new LinkedHashMap<>();
    private final List<AuditEntry> audit = new ArrayList<>();
    private final AtomicInteger sequence = new AtomicInteger(1);
    private final IncidentService incidents;
    private final IncidentEvents events;
    private final Clock clock;

    public ApprovalService(IncidentService incidents, IncidentEvents events, Clock clock) {
        this.incidents = incidents;
        this.events = events;
        this.clock = clock;
        // The seeded runbook steps. The last one is out of scope on purpose, so the console
        // shows the gate blocking a command rather than only queuing it.
        seed("INC-2041", "Roll back checkout-api to the previous release", "helm rollback checkout-api 0", "checkout-api");
        seed("INC-2041", "Shed non-critical traffic", "kubectl -n commerce scale deploy/recommendations --replicas=0", "recommendations");
        seed("INC-2040", "Restart the notifications consumer", "kubectl -n platform rollout restart deploy/notifications", "notifications");
    }

    /** Runs a proposal through the policy and returns it in whichever state the policy leaves it. */
    public synchronized ProposedAction propose(String incidentId, Proposal request) {
        Incident incident = incidents.get(incidentId);
        if (incident.status() == IncidentStatus.RESOLVED) {
            throw new ApprovalException(HttpStatus.CONFLICT, incidentId + " is resolved; no new actions can be proposed");
        }
        ProposedAction action = evaluate(incident, request);
        incidents.note(incidentId, describe(action), action.proposedBy());
        events.publish("action.updated", action);
        return action;
    }

    /** Clears an action waiting for a person. The approver must not be the person who asked. */
    public synchronized ProposedAction approve(String actionId, String approver, String reason) {
        return decide(actionId, approver, reason, ActionState.APPROVED, "approved", "Approved");
    }

    public synchronized ProposedAction reject(String actionId, String approver, String reason) {
        return decide(actionId, approver, reason, ActionState.REJECTED, "rejected", "Rejected");
    }

    public synchronized List<ProposedAction> list() {
        return actions.values().stream()
                .sorted(Comparator.comparing(ProposedAction::proposedAt).reversed())
                .toList();
    }

    public synchronized List<ProposedAction> forIncident(String incidentId) {
        incidents.get(incidentId); // 404 for an unknown incident
        return list().stream().filter(a -> a.incidentId().equals(incidentId)).toList();
    }

    /** Newest first. */
    public synchronized List<AuditEntry> audit() {
        return audit.reversed();
    }

    private ProposedAction evaluate(Incident incident, Proposal request) {
        Instant now = clock.instant();
        String id = "ACT-" + sequence.getAndIncrement();
        String title = request.title().trim();
        String command = request.command().trim();
        String service = request.service().trim();
        String proposer = request.proposedBy() == null || request.proposedBy().isBlank() ? "You" : request.proposedBy().trim();
        Risk risk = ApprovalPolicy.classify(command);
        boolean inScope = ApprovalPolicy.inScope(incident, service);

        ProposedAction action;
        String event;
        if (!inScope) {
            action = new ProposedAction(id, incident.id(), title, command, service, risk, ActionState.BLOCKED,
                    proposer, now, POLICY, now, service + " is not part of " + incident.id() + ", so the gate blocked it");
            event = "blocked";
        } else if (ApprovalPolicy.autoApprove(risk, inScope)) {
            action = new ProposedAction(id, incident.id(), title, command, service, risk, ActionState.APPROVED,
                    proposer, now, POLICY, now, "Low risk and in scope, cleared without a person");
            event = "auto-approved";
        } else {
            action = new ProposedAction(id, incident.id(), title, command, service, risk,
                    ActionState.AWAITING_APPROVAL, proposer, now, null, null, null);
            event = "proposed";
        }
        actions.put(id, action);
        audit.add(new AuditEntry(now, id, incident.id(), event, action.proposedBy(), title + " · " + command));
        return action;
    }

    private ProposedAction decide(String actionId, String approver, String reason, ActionState next,
                                  String event, String verb) {
        ProposedAction current = actions.get(actionId);
        if (current == null) {
            throw new ApprovalException(HttpStatus.NOT_FOUND, "No action with id " + actionId);
        }
        if (current.state() != ActionState.AWAITING_APPROVAL) {
            throw new ApprovalException(HttpStatus.CONFLICT,
                    actionId + " is already " + current.state().name().toLowerCase().replace('_', ' '));
        }
        if (approver == null || approver.isBlank() || approver.trim().equalsIgnoreCase(COPILOT)) {
            throw new ApprovalException(HttpStatus.BAD_REQUEST, "Name the person making the decision");
        }
        String who = approver.trim();
        if (who.equalsIgnoreCase(current.proposedBy())) {
            throw new ApprovalException(HttpStatus.CONFLICT, "The person who asked for an action cannot approve it");
        }
        Instant now = clock.instant();
        String note = reason == null || reason.isBlank() ? null : reason.trim();
        ProposedAction updated = current.decide(next, who, now, note);
        actions.put(actionId, updated);
        audit.add(new AuditEntry(now, actionId, updated.incidentId(), event, who,
                updated.title() + (note == null ? "" : " · " + note)));
        incidents.note(updated.incidentId(), verb + ": " + updated.title(), who);
        events.publish("action.updated", updated);
        return updated;
    }

    private void seed(String incidentId, String title, String command, String service) {
        // Seeded actions are audited but do not touch the timeline, so the seeded timelines stay as they were.
        evaluate(incidents.get(incidentId), new Proposal(title, command, service, COPILOT));
    }

    private static String describe(ProposedAction action) {
        return switch (action.state()) {
            case BLOCKED -> "Blocked: " + action.title() + " (out of scope)";
            case APPROVED -> "Cleared: " + action.title() + " (" + action.risk().name().toLowerCase() + " risk)";
            default -> "Awaiting approval: " + action.title() + " (" + action.risk().name().toLowerCase() + " risk)";
        };
    }
}
