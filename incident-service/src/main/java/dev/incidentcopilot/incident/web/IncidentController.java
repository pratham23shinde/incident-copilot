package dev.incidentcopilot.incident.web;

import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.service.IncidentService;
import dev.incidentcopilot.incident.stream.IncidentEvents;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;

@RestController
@RequestMapping("/api/incidents")
public class IncidentController {

    /** Body of a status change. {@code label} becomes the timeline entry; it is optional. */
    public record StatusChange(
            @NotNull IncidentStatus status,
            @Size(max = 160) String label,
            @Size(max = 60) String actor) {
    }

    private final IncidentService incidents;
    private final IncidentEvents events;

    public IncidentController(IncidentService incidents, IncidentEvents events) {
        this.incidents = incidents;
        this.events = events;
    }

    @GetMapping
    public List<Incident> list(@RequestParam(name = "q", required = false) String query) {
        return incidents.list(query);
    }

    @GetMapping("/{id}")
    public Incident get(@PathVariable String id) {
        return incidents.get(id);
    }

    @PostMapping("/{id}/status")
    public Incident changeStatus(@PathVariable String id, @Valid @RequestBody StatusChange body) {
        return incidents.changeStatus(id, body.status(), body.label(), body.actor());
    }

    /** Live feed: incident.created and incident.updated events as they happen. */
    @GetMapping(value = "/stream", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream() {
        return events.subscribe();
    }
}
