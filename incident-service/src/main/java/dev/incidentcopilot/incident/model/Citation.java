package dev.incidentcopilot.incident.model;

import java.util.List;

/** A claim the copilot makes, tied to the log lines that support it. */
public record Citation(String claim, List<String> logIds) {
}
