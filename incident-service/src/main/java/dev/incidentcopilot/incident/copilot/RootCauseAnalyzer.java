package dev.incidentcopilot.incident.copilot;

import dev.incidentcopilot.incident.model.Citation;
import dev.incidentcopilot.incident.model.LogLevel;
import dev.incidentcopilot.incident.model.LogLine;
import dev.incidentcopilot.incident.model.RootCauseSummary;
import dev.incidentcopilot.incident.model.ServiceHealth;
import dev.incidentcopilot.incident.model.Times;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * Rule-based copilot. It never invents a claim: every citation points at log lines that
 * exist on the incident, and the root cause is the service whose failing logs are not
 * explained by a failing dependency. The rules are deliberately simple so they can be read
 * and argued with; an LLM narrator can replace the wording later without changing the evidence.
 */
@Component
public class RootCauseAnalyzer {

    public record Analysis(String rootCause, RootCauseSummary summary) {
    }

    public Analysis analyze(List<LogLine> logs, List<ServiceHealth> services, Instant now) {
        Map<String, List<LogLine>> flagged = logs.stream()
                .filter(line -> line.level() != LogLevel.INFO)
                .collect(Collectors.groupingBy(LogLine::service, LinkedHashMap::new, Collectors.toList()));
        if (flagged.isEmpty()) {
            return new Analysis(null, RootCauseSummary.analysing(now));
        }

        Map<String, ServiceHealth> byName = services.stream()
                .collect(Collectors.toMap(ServiceHealth::name, s -> s, (a, b) -> a));
        Set<String> candidates = flagged.keySet();

        // Errors beat warnings; among equals, the one that failed first wins.
        Comparator<String> rank = Comparator
                .comparing((String s) -> !hasError(flagged.get(s)))
                .thenComparing(s -> firstTs(flagged.get(s)));

        // A service is a root candidate only if none of its dependencies is also flagged.
        List<String> roots = candidates.stream()
                .filter(s -> dependencies(byName, s).noneMatch(candidates::contains))
                .sorted(rank)
                .toList();
        String root = roots.isEmpty()
                ? candidates.stream().sorted(rank).findFirst().orElseThrow()
                : roots.get(0);

        List<LogLine> rootLogs = flagged.get(root);
        boolean rootErrors = hasError(rootLogs);
        List<String> dependents = candidates.stream()
                .filter(s -> !s.equals(root) && dependencies(byName, s).anyMatch(root::equals))
                .sorted()
                .toList();

        double confidence = Math.min(0.92,
                (rootErrors ? 0.55 : 0.40)
                        + 0.07 * Math.min(rootLogs.size(), 4)
                        + (dependents.isEmpty() ? 0 : 0.05));

        List<Citation> citations = new ArrayList<>();
        citations.add(new Citation(
                root + " logged " + rootLogs.size() + " " + (rootErrors ? "error" : "warning")
                        + " line(s), first at " + firstTs(rootLogs),
                ids(rootLogs)));
        flagged.keySet().stream()
                .filter(s -> !s.equals(root))
                .sorted(Comparator.comparing(s -> firstTs(flagged.get(s))))
                .limit(2)
                .forEach(s -> citations.add(new Citation(
                        s + " shows " + flagged.get(s).size() + " warning or error line(s) from "
                                + firstTs(flagged.get(s)),
                        ids(flagged.get(s)))));

        String headline = rootErrors
                ? "Most likely cause: " + root + " is failing."
                : "Likely cause: " + root + " is degraded.";
        String body = root + " logged " + rootLogs.size() + " warning or error line(s) starting "
                + firstTs(rootLogs) + ". "
                + (dependents.isEmpty()
                        ? "No service that depends on it shows symptoms yet."
                        : "Services that depend on it and show symptoms: " + String.join(", ", dependents) + ".");

        return new Analysis(root, new RootCauseSummary(
                round(confidence), headline, body, citations, now));
    }

    private static Stream<String> dependencies(Map<String, ServiceHealth> byName, String service) {
        return Optional.ofNullable(byName.get(service))
                .map(s -> s.dependsOn().stream())
                .orElseGet(Stream::empty);
    }

    private static boolean hasError(List<LogLine> lines) {
        return lines.stream().anyMatch(l -> l.level() == LogLevel.ERROR);
    }

    private static String firstTs(List<LogLine> lines) {
        return lines.stream().map(LogLine::ts).min(Comparator.naturalOrder()).orElse("");
    }

    private static List<String> ids(List<LogLine> lines) {
        return lines.stream().map(LogLine::id).toList();
    }

    private static double round(double value) {
        return Math.round(value * 100.0) / 100.0;
    }
}
