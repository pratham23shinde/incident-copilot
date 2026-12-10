package dev.incidentcopilot.incident.web;

import dev.incidentcopilot.incident.catalog.CatalogService;
import dev.incidentcopilot.incident.model.Runbook;
import dev.incidentcopilot.incident.model.ServiceHealth;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;

@RestController
@RequestMapping("/api")
public class CatalogController {

    private final CatalogService catalog;

    public CatalogController(CatalogService catalog) {
        this.catalog = catalog;
    }

    @GetMapping("/services")
    public List<ServiceHealth> services() {
        return catalog.services();
    }

    @GetMapping("/runbooks")
    public List<Runbook> runbooks() {
        return catalog.runbooks();
    }

    @GetMapping("/runbooks/{id}")
    public Runbook runbook(@PathVariable String id) {
        return catalog.runbook(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "No runbook with id " + id));
    }
}
