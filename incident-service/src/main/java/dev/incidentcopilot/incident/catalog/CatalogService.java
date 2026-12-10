package dev.incidentcopilot.incident.catalog;

import dev.incidentcopilot.incident.model.Runbook;
import dev.incidentcopilot.incident.model.ServiceHealth;
import dev.incidentcopilot.incident.seed.SeedData;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Read-only service topology and runbooks. */
@Service
public class CatalogService {

    private final List<ServiceHealth> services = SeedData.services();
    private final Map<String, Runbook> runbooks = SeedData.runbooks().stream()
            .collect(Collectors.toMap(Runbook::id, Function.identity(), (a, b) -> a, java.util.LinkedHashMap::new));

    public List<ServiceHealth> services() {
        return services;
    }

    public List<Runbook> runbooks() {
        return List.copyOf(runbooks.values());
    }

    public Optional<Runbook> runbook(String id) {
        return Optional.ofNullable(runbooks.get(id));
    }
}
