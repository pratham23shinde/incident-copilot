package dev.incidentcopilot.incident.service;

public class IncidentNotFoundException extends RuntimeException {

    public IncidentNotFoundException(String id) {
        super("No incident with id " + id);
    }
}
