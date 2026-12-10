package dev.incidentcopilot.incident.model;

/** {@code ts} is HH:mm; {@code actor} is who or what did it (pager, copilot, a person). */
public record TimelineEvent(String ts, String text, String actor) {
}
