package dev.incidentcopilot.incident.service;

import dev.incidentcopilot.incident.copilot.RootCauseAnalyzer;
import dev.incidentcopilot.incident.catalog.CatalogService;
import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.model.LogLine;
import dev.incidentcopilot.incident.model.RootCauseSummary;
import dev.incidentcopilot.incident.model.Times;
import dev.incidentcopilot.incident.model.TimelineEvent;
import dev.incidentcopilot.incident.seed.SeedData;
import dev.incidentcopilot.incident.stream.IncidentEvents;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Owns incident state. Everything is in memory and guarded by one lock: the console is
 * the only writer, the volumes are small, and a lock keeps the copilot's writes consistent
 * with status changes made by a person.
 */
@Service
public class IncidentService {

    private final Map<String, Incident> incidents = new LinkedHashMap<>();
    private final AtomicInteger sequence = new AtomicInteger(2042);
    private final RootCauseAnalyzer analyzer;
    private final CatalogService catalog;
    private final IncidentEvents events;
    private final Clock clock;

    public IncidentService(RootCauseAnalyzer analyzer, CatalogService catalog, IncidentEvents events, Clock clock) {
        this.analyzer = analyzer;
        this.catalog = catalog;
        this.events = events;
        this.clock = clock;
        Instant now = clock.instant();
        for (Incident seeded : SeedData.incidents(now)) {
            RootCauseAnalyzer.Analysis analysis = analyzer.analyze(seeded.logs(), catalog.services(), now);
            incidents.put(seeded.id(), seeded.withAnalysis(analysis.rootCause(), analysis.summary(), seeded.logs(), null));
        }
    }

    /** Open incidents first by severity, then newest first, the order the console shows. */
    public synchronized List<Incident> list(String query) {
        String q = query == null ? "" : query.trim().toLowerCase(Locale.ROOT);
        Comparator<Incident> order = Comparator
                .comparing((Incident i) -> i.severity().ordinal())
                .thenComparing(Incident::openedAt, Comparator.reverseOrder());
        return incidents.values().stream()
                .filter(i -> q.isEmpty()
                        || i.id().toLowerCase(Locale.ROOT).contains(q)
                        || i.title().toLowerCase(Locale.ROOT).contains(q)
                        || i.services().stream().anyMatch(s -> s.contains(q)))
                .sorted(order)
                .toList();
    }

    public synchronized Incident get(String id) {
        return find(id).orElseThrow(() -> new IncidentNotFoundException(id));
    }

    public synchronized Incident changeStatus(String id, IncidentStatus status, String label, String actor) {
        Incident current = get(id);
        Instant now = clock.instant();
        String text = (label == null || label.isBlank())
                ? "Status set to " + status.wire()
                : label.trim();
        Incident updated = current.withStatus(status, now,
                new TimelineEvent(Times.hhmm(now), text, actor == null || actor.isBlank() ? "You" : actor));
        incidents.put(id, updated);
        events.publish("incident.updated", updated);
        return updated;
    }

    /** Opens an incident from an alert. Logs arrive later through {@link #investigate}. */
    public synchronized Incident open(SeedData.Alert alert) {
        Instant now = clock.instant();
        String id = "INC-" + sequence.getAndIncrement();
        Incident opened = new Incident(
                id,
                alert.title(),
                alert.severity(),
                IncidentStatus.INVESTIGATING,
                alert.services(),
                now,
                null,
                alert.owner(),
                alert.impact(),
                alert.runbookId(),
                null,
                RootCauseSummary.analysing(now),
                List.of(),
                List.of(new TimelineEvent(Times.hhmm(now), "Alert fired", "pager")));
        incidents.put(id, opened);
        events.publish("incident.created", opened);
        return opened;
    }

    /**
     * Adds the log lines an investigation found, then re-runs the copilot over everything
     * the incident now holds. Does nothing if the incident was resolved in the meantime.
     */
    public synchronized Optional<Incident> investigate(String id, List<SeedData.ScriptedLog> script) {
        Optional<Incident> found = find(id);
        if (found.isEmpty() || found.get().status() == IncidentStatus.RESOLVED) {
            return Optional.empty();
        }
        Incident current = found.get();
        Instant now = clock.instant();
        List<LogLine> logs = new ArrayList<>(current.logs());
        for (SeedData.ScriptedLog line : script) {
            logs.add(new LogLine(
                    String.format(Locale.ROOT, "s-%02d", logs.size() + 1),
                    Times.hhmmss(now),
                    line.service(),
                    line.level(),
                    line.message()));
        }
        RootCauseAnalyzer.Analysis analysis = analyzer.analyze(logs, catalog.services(), now);
        int citations = analysis.summary().citations().size();
        Incident updated = current.withAnalysis(analysis.rootCause(), analysis.summary(), logs,
                new TimelineEvent(Times.hhmm(now),
                        "Root-cause summary generated, " + citations + " citation" + (citations == 1 ? "" : "s"),
                        "copilot"));
        incidents.put(id, updated);
        events.publish("incident.updated", updated);
        return Optional.of(updated);
    }

    /**
     * Keeps the console readable: once more than {@code maxOpen} incidents are open, the
     * oldest are resolved with a timeline note. Real deployments would resolve these by hand.
     */
    public synchronized void autoResolveBeyond(int maxOpen) {
        List<Incident> open = incidents.values().stream()
                .filter(i -> i.status() != IncidentStatus.RESOLVED)
                .sorted(Comparator.comparing(Incident::openedAt))
                .toList();
        int excess = open.size() - maxOpen;
        for (int n = 0; n < excess; n++) {
            changeStatus(open.get(n).id(), IncidentStatus.RESOLVED, "Resolved after mitigation", "copilot");
        }
    }

    /** Adds a timeline entry from another part of the service, such as the approval gate. */
    public synchronized Incident note(String id, String text, String actor) {
        Incident updated = get(id).withEvent(new TimelineEvent(Times.hhmm(clock.instant()), text, actor));
        incidents.put(id, updated);
        events.publish("incident.updated", updated);
        return updated;
    }

    private Optional<Incident> find(String id) {
        return Optional.ofNullable(incidents.get(id));
    }
}
