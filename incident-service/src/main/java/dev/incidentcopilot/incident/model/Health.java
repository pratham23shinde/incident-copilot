package dev.incidentcopilot.incident.model;

import com.fasterxml.jackson.annotation.JsonCreator;
import com.fasterxml.jackson.annotation.JsonValue;

public enum Health {
    HEALTHY("healthy"),
    DEGRADED("degraded"),
    DOWN("down");

    private final String wire;

    Health(String wire) {
        this.wire = wire;
    }

    @JsonValue
    public String wire() {
        return wire;
    }

    @JsonCreator
    public static Health fromWire(String value) {
        for (Health health : values()) {
            if (health.wire.equalsIgnoreCase(value)) {
                return health;
            }
        }
        throw new IllegalArgumentException("Unknown health: " + value);
    }
}
