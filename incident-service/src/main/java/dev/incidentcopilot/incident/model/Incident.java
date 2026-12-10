package dev.incidentcopilot.incident.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;

/**
 * One incident as the console reads it. Immutable: every change returns a new record
 * so the store can hand out snapshots without locking callers.
 */
public record Incident(
        String id,
        String title,
        Severity severity,
        IncidentStatus status,
        List<String> services,
        Instant openedAt,
        Instant resolvedAt,
        String owner,
        String impact,
        String runbookId,
        String rootCause,
        RootCauseSummary summary,
        List<LogLine> logs,
        List<TimelineEvent> timeline) {

    public Incident {
        services = List.copyOf(services);
        logs = List.copyOf(logs);
        timeline = List.copyOf(timeline);
    }

    public Incident withStatus(IncidentStatus newStatus, Instant at, TimelineEvent event) {
        List<TimelineEvent> next = new ArrayList<>(timeline);
        next.add(event);
        return new Incident(id, title, severity, newStatus, services, openedAt,
                newStatus == IncidentStatus.RESOLVED ? at : null,
                owner, impact, runbookId, rootCause, summary, logs, next);
    }

    /** Adds a timeline entry without changing anything else, such as an approval decision. */
    public Incident withEvent(TimelineEvent event) {
        List<TimelineEvent> next = new ArrayList<>(timeline);
        next.add(event);
        return new Incident(id, title, severity, status, services, openedAt, resolvedAt,
                owner, impact, runbookId, rootCause, summary, logs, next);
    }

    public Incident withAnalysis(String newRootCause, RootCauseSummary newSummary,
                                 List<LogLine> newLogs, TimelineEvent event) {
        List<TimelineEvent> next = new ArrayList<>(timeline);
        if (event != null) {
            next.add(event);
        }
        return new Incident(id, title, severity, status, services, openedAt, resolvedAt,
                owner, impact, runbookId, newRootCause, newSummary, newLogs, next);
    }
}
