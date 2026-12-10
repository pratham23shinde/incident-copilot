package dev.incidentcopilot.incident.stream;

import dev.incidentcopilot.incident.seed.SeedData;
import dev.incidentcopilot.incident.service.IncidentService;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.TaskScheduler;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Stands in for the alerting system. It raises an alert on a timer, then, after a short
 * investigation delay, writes the log lines that back it up and lets the copilot analyse them.
 * Switch it off with {@code incident.simulator.enabled=false} when real alerts are wired in.
 */
@Component
@ConditionalOnProperty(name = "incident.simulator.enabled", havingValue = "true", matchIfMissing = true)
public class IncidentSimulator {

    /** Open incidents never exceed this, so the console stays readable during a demo. */
    private static final int MAX_OPEN = 10;

    private final IncidentService incidents;
    private final TaskScheduler scheduler;
    private final Duration investigationDelay;
    private final AtomicInteger next = new AtomicInteger();

    public IncidentSimulator(IncidentService incidents, TaskScheduler scheduler,
                             @org.springframework.beans.factory.annotation.Value("${incident.simulator.investigation-delay:PT20S}")
                             Duration investigationDelay) {
        this.incidents = incidents;
        this.scheduler = scheduler;
        this.investigationDelay = investigationDelay;
    }

    @Scheduled(initialDelayString = "${incident.simulator.initial-delay:PT5S}",
               fixedDelayString = "${incident.simulator.interval:PT14S}")
    public void raiseAlert() {
        incidents.autoResolveBeyond(MAX_OPEN);
        List<SeedData.Alert> pool = SeedData.alertPool();
        SeedData.Alert alert = pool.get(Math.floorMod(next.getAndIncrement(), pool.size()));
        String id = incidents.open(alert).id();
        scheduler.schedule(() -> incidents.investigate(id, alert.script()),
                Instant.now().plus(investigationDelay));
    }
}
