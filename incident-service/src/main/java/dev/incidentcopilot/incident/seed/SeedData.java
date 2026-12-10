package dev.incidentcopilot.incident.seed;

import dev.incidentcopilot.incident.model.Health;
import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.model.LogLevel;
import dev.incidentcopilot.incident.model.LogLine;
import dev.incidentcopilot.incident.model.RootCauseSummary;
import dev.incidentcopilot.incident.model.Runbook;
import dev.incidentcopilot.incident.model.RunbookStep;
import dev.incidentcopilot.incident.model.ServiceHealth;
import dev.incidentcopilot.incident.model.Severity;
import dev.incidentcopilot.incident.model.TimelineEvent;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Starting state for the console: the same services, runbooks and two open incidents
 * the UI was built against. The copilot re-analyses the seeded logs at startup, so the
 * summaries shown are derived from the logs, not typed in.
 */
public final class SeedData {

    /** A line the simulator writes into an incident once the investigation starts. */
    public record ScriptedLog(String service, LogLevel level, String message) {
    }

    /** An alert the simulator can raise, with the log lines that will back it up. */
    public record Alert(
            String title,
            Severity severity,
            List<String> services,
            String owner,
            String impact,
            String runbookId,
            List<ScriptedLog> script) {
    }

    private SeedData() {
    }

    public static List<ServiceHealth> services() {
        return List.of(
                svc("gateway", "Edge", Health.HEALTHY, 84, 0.02, List.of(82, 80, 85, 83, 84, 86, 84), "checkout-api"),
                svc("checkout-api", "Commerce", Health.DEGRADED, 1310, 4.6, List.of(120, 140, 210, 480, 920, 1180, 1310), "payments", "inventory"),
                svc("payments", "Payments", Health.DEGRADED, 640, 1.9, List.of(300, 310, 330, 420, 560, 610, 640), "ledger"),
                svc("inventory", "Supply", Health.HEALTHY, 112, 0.1, List.of(110, 108, 115, 111, 113, 110, 112), "postgres-orders"),
                svc("ledger", "Payments", Health.HEALTHY, 96, 0.05, List.of(95, 96, 94, 97, 95, 96, 96)),
                svc("notifications", "Platform", Health.DOWN, 0, 100, List.of(90, 88, 91, 40, 0, 0, 0), "kafka"),
                svc("kafka", "Platform", Health.HEALTHY, 18, 0, List.of(18, 17, 19, 18, 18, 17, 18)),
                svc("postgres-orders", "Data", Health.DEGRADED, 410, 0.8, List.of(200, 205, 220, 260, 340, 390, 410))
        );
    }

    public static List<Runbook> runbooks() {
        return List.of(
                new Runbook("rb-latency-db", "Elevated latency from the orders database",
                        "postgres-orders, checkout-api", "2026-11-18", List.of(
                        new RunbookStep("Confirm the slow queries",
                                "SELECT query, mean_exec_time FROM pg_stat_statements ORDER BY mean_exec_time DESC LIMIT 10;",
                                "Look for a plan that changed after the last deploy."),
                        new RunbookStep("Check connection pool saturation", null,
                                "If active connections are at the pool max, scale the pool before touching queries."),
                        new RunbookStep("Shed non-critical traffic",
                                "kubectl -n commerce scale deploy/recommendations --replicas=0",
                                "Only with the incident commander's approval."),
                        new RunbookStep("Roll back if the last deploy changed a query",
                                "helm rollback checkout-api 0",
                                "Record the revision in the timeline."))),
                new Runbook("rb-notifications-down", "Notifications consumer stopped",
                        "notifications, kafka", "2026-10-02", List.of(
                        new RunbookStep("Check consumer group lag",
                                "kafka-consumer-groups --bootstrap-server kafka:9092 --describe --group notifications", null),
                        new RunbookStep("Restart the consumer deployment",
                                "kubectl -n platform rollout restart deploy/notifications", null),
                        new RunbookStep("Replay from the last committed offset", null,
                                "Replay is idempotent by message key. Confirm before enabling.")))
        );
    }

    public static List<Incident> incidents(Instant now) {
        Incident checkout = new Incident(
                "INC-2041",
                "Checkout p99 latency above 1.2 s",
                Severity.SEV2,
                IncidentStatus.MITIGATING,
                List.of("checkout-api", "payments", "postgres-orders"),
                now.minus(Duration.ofMinutes(47)),
                null,
                "R. Iyer",
                "3.1% of checkouts timing out",
                "rb-latency-db",
                null,
                RootCauseSummary.analysing(now),
                List.of(
                        new LogLine("l-01", "09:30:04", "checkout-api", LogLevel.INFO, "deployed version=4.18.2 replicas=6/6"),
                        new LogLine("l-02", "09:36:51", "checkout-api", LogLevel.WARN, "request duration exceeded 800ms route=/checkout/confirm"),
                        new LogLine("l-03", "09:38:17", "postgres-orders", LogLevel.WARN, "seq scan orders rows=2.1M filter=status"),
                        new LogLine("l-04", "09:39:02", "postgres-orders", LogLevel.ERROR, "statement_timeout exceeded after 5000ms query=orders_by_status"),
                        new LogLine("l-05", "09:40:33", "checkout-api", LogLevel.ERROR, "connection pool exhausted active=40 waiting=112"),
                        new LogLine("l-06", "09:44:10", "inventory", LogLevel.INFO, "reservation latency normal p99=112ms"),
                        new LogLine("l-07", "09:47:26", "payments", LogLevel.WARN, "upstream timeout from checkout-api retries=2")),
                List.of(
                        new TimelineEvent("09:41", "Alert fired: checkout p99 above threshold for 5 minutes", "pager"),
                        new TimelineEvent("09:43", "Incident opened as SEV2, R. Iyer took command", "R. Iyer"),
                        new TimelineEvent("09:58", "Connection pool raised 40 to 60 as a stopgap", "M. Patel")));

        Incident notifications = new Incident(
                "INC-2040",
                "Notification delivery stopped",
                Severity.SEV1,
                IncidentStatus.INVESTIGATING,
                List.of("notifications", "kafka"),
                now.minus(Duration.ofMinutes(86)),
                null,
                "A. Costa",
                "No password reset or order emails since 09:08",
                "rb-notifications-down",
                null,
                RootCauseSummary.analysing(now),
                List.of(
                        new LogLine("n-01", "09:06:12", "kafka", LogLevel.INFO, "schema registry: subject=order.events version=7 registered"),
                        new LogLine("n-02", "09:08:40", "notifications", LogLevel.WARN, "consumer lag=4820 group=notifications partition=3"),
                        new LogLine("n-03", "09:08:41", "notifications", LogLevel.ERROR, "deserialisation failed partition=3 offset=918274 expected=v6"),
                        new LogLine("n-04", "09:12:03", "notifications", LogLevel.ERROR, "consumer stopped after 5 failed polls")),
                List.of(
                        new TimelineEvent("09:12", "Alert fired: notifications consumer down", "pager"),
                        new TimelineEvent("09:14", "Opened as SEV1, A. Costa took command", "A. Costa")));

        // Newest-first is not required here; the service sorts for the console.
        return List.of(checkout, notifications);
    }

    /** Alerts the simulator raises after startup. Each carries the log lines the investigation will find. */
    public static List<Alert> alertPool() {
        return List.of(
                new Alert("Inventory reservations returning 503", Severity.SEV3,
                        List.of("inventory", "postgres-orders"), "unassigned", "0.2% of reservations", "rb-latency-db",
                        List.of(
                                new ScriptedLog("postgres-orders", LogLevel.WARN, "lock wait on stock_reservations 1200ms"),
                                new ScriptedLog("inventory", LogLevel.WARN, "connection to postgres-orders slow p99=880ms"),
                                new ScriptedLog("inventory", LogLevel.ERROR, "reservation write returned 503 retries=3"))),
                new Alert("Gateway TLS handshake errors in eu-west", Severity.SEV2,
                        List.of("gateway"), "unassigned", "Mobile clients in one region", "rb-latency-db",
                        List.of(
                                new ScriptedLog("gateway", LogLevel.ERROR, "TLS handshake failed region=eu-west client=mobile"),
                                new ScriptedLog("gateway", LogLevel.WARN, "handshake retry rate 4.1/s"),
                                new ScriptedLog("gateway", LogLevel.ERROR, "certificate chain incomplete for edge-eu-3"))),
                new Alert("Ledger write lag above 2 s", Severity.SEV3,
                        List.of("ledger", "payments"), "unassigned", "Settlement delayed", "rb-latency-db",
                        List.of(
                                new ScriptedLog("ledger", LogLevel.WARN, "write latency p99=2300ms batch=settlement"),
                                new ScriptedLog("payments", LogLevel.WARN, "upstream timeout from ledger retries=1"),
                                new ScriptedLog("ledger", LogLevel.WARN, "fsync stall 640ms volume=ledger-01")))
        );
    }

    private static ServiceHealth svc(String name, String team, Health health, int p99, double errorRate,
                                     List<Integer> trend, String... dependsOn) {
        return new ServiceHealth(name, team, health, p99, errorRate, trend, List.of(dependsOn));
    }
}
