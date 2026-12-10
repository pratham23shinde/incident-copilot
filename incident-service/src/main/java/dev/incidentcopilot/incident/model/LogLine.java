package dev.incidentcopilot.incident.model;

/** One log line as the copilot cites it. {@code ts} is HH:mm:ss, the same shape the console shows. */
public record LogLine(String id, String ts, String service, LogLevel level, String message) {
}
