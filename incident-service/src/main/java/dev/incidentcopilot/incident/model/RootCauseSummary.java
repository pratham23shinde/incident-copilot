package dev.incidentcopilot.incident.model;

import java.time.Instant;
import java.util.List;

public record RootCauseSummary(
        double confidence,
        String headline,
        String body,
        List<Citation> citations,
        Instant generatedAt) {

    /** The summary shown before any log line has been analysed. */
    public static RootCauseSummary analysing(Instant now) {
        return new RootCauseSummary(
                0,
                "Analysing logs",
                "The copilot is still collecting evidence for this incident.",
                List.of(),
                now);
    }
}
