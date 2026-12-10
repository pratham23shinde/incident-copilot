package dev.incidentcopilot.incident.copilot;

import dev.incidentcopilot.incident.catalog.CatalogService;
import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.LogLevel;
import dev.incidentcopilot.incident.model.LogLine;
import dev.incidentcopilot.incident.seed.SeedData;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

import static org.assertj.core.api.Assertions.assertThat;

class RootCauseAnalyzerTest {

    private final RootCauseAnalyzer analyzer = new RootCauseAnalyzer();
    private final CatalogService catalog = new CatalogService();
    private final Instant now = Instant.parse("2026-12-10T10:00:00Z");

    @Test
    void checkoutLatencyPointsAtOrdersDatabaseNotTheVictimServices() {
        Incident checkout = SeedData.incidents(now).get(0);

        RootCauseAnalyzer.Analysis result = analyzer.analyze(checkout.logs(), catalog.services(), now);

        assertThat(result.rootCause()).isEqualTo("postgres-orders");
        assertThat(result.summary().headline()).contains("postgres-orders");
    }

    @Test
    void notificationsOutageBlamesTheConsumerNotKafka() {
        Incident notifications = SeedData.incidents(now).get(1);

        RootCauseAnalyzer.Analysis result = analyzer.analyze(notifications.logs(), catalog.services(), now);

        assertThat(result.rootCause()).isEqualTo("notifications");
    }

    @Test
    void everyCitationPointsAtLogLinesThatExist() {
        for (Incident incident : SeedData.incidents(now)) {
            RootCauseAnalyzer.Analysis result = analyzer.analyze(incident.logs(), catalog.services(), now);
            Set<String> ids = incident.logs().stream().map(LogLine::id).collect(Collectors.toSet());

            assertThat(result.summary().citations()).isNotEmpty();
            result.summary().citations().forEach(c ->
                    assertThat(ids).containsAll(c.logIds()));
        }
    }

    @Test
    void noFlaggedLinesMeansNoRootCause() {
        List<LogLine> infoOnly = List.of(
                new LogLine("i-1", "10:00:00", "gateway", LogLevel.INFO, "healthy"));

        RootCauseAnalyzer.Analysis result = analyzer.analyze(infoOnly, catalog.services(), now);

        assertThat(result.rootCause()).isNull();
        assertThat(result.summary().headline()).isEqualTo("Analysing logs");
    }

    @Test
    void warningOnlyLeafIsStillFoundWhenItsCallerIsTheSymptom() {
        List<LogLine> logs = List.of(
                new LogLine("w-1", "10:01:00", "ledger", LogLevel.WARN, "write latency p99=2300ms"),
                new LogLine("w-2", "10:01:05", "payments", LogLevel.WARN, "upstream timeout from ledger"));

        RootCauseAnalyzer.Analysis result = analyzer.analyze(logs, catalog.services(), now);

        assertThat(result.rootCause()).isEqualTo("ledger");
        assertThat(result.summary().headline()).startsWith("Likely cause");
    }
}
