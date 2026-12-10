package dev.incidentcopilot.incident.model;

import java.util.List;

/** {@code dependsOn} points downstream: checkout-api depends on payments. */
public record ServiceHealth(
        String name,
        String team,
        Health health,
        int p99Ms,
        double errorRate,
        List<Integer> trend,
        List<String> dependsOn) {

    public ServiceHealth {
        trend = List.copyOf(trend);
        dependsOn = List.copyOf(dependsOn);
    }
}
