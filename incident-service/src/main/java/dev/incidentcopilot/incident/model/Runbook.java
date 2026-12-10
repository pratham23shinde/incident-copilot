package dev.incidentcopilot.incident.model;

import java.util.List;

public record Runbook(String id, String title, String scope, String lastReviewed, List<RunbookStep> steps) {

    public Runbook {
        steps = List.copyOf(steps);
    }
}
