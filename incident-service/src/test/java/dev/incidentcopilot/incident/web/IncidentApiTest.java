package dev.incidentcopilot.incident.web;

import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.seed.SeedData;
import dev.incidentcopilot.incident.service.IncidentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "incident.simulator.enabled=false")
@AutoConfigureMockMvc
class IncidentApiTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    IncidentService incidents;

    @Test
    void listsSeededIncidentsWithSev1First() throws Exception {
        mvc.perform(get("/api/incidents"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].id").value("INC-2040"))
                .andExpect(jsonPath("$[0].severity").value("SEV1"));
    }

    @Test
    void searchFiltersByServiceName() throws Exception {
        mvc.perform(get("/api/incidents").param("q", "kafka"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value("INC-2040"));
    }

    @Test
    void incidentCarriesCopilotSummaryWithCitations() throws Exception {
        mvc.perform(get("/api/incidents/INC-2041"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.rootCause").value("postgres-orders"))
                .andExpect(jsonPath("$.summary.citations.length()").value(3))
                .andExpect(jsonPath("$.logs.length()").value(7))
                .andExpect(jsonPath("$.openedAt").isString());
    }

    @Test
    void unknownIncidentIsNotFound() throws Exception {
        mvc.perform(get("/api/incidents/INC-9999"))
                .andExpect(status().isNotFound());
    }

    @Test
    void statusChangeIsRecordedOnTheTimeline() throws Exception {
        mvc.perform(post("/api/incidents/INC-2040/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"identified\",\"label\":\"Consumer offset issue confirmed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("identified"))
                .andExpect(jsonPath("$.timeline[2].text").value("Consumer offset issue confirmed"))
                .andExpect(jsonPath("$.timeline[2].actor").value("You"));
    }

    @Test
    void resolvingStampsResolvedAt() throws Exception {
        mvc.perform(post("/api/incidents/INC-2041/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"resolved\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("resolved"))
                .andExpect(jsonPath("$.resolvedAt").isString());
    }

    @Test
    void unknownStatusIsBadRequest() throws Exception {
        mvc.perform(post("/api/incidents/INC-2040/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\":\"exploding\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void servicesAndRunbooksAreServed() throws Exception {
        mvc.perform(get("/api/services"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(8));
        mvc.perform(get("/api/runbooks/rb-latency-db"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.steps.length()").value(4));
        mvc.perform(get("/api/runbooks/nope"))
                .andExpect(status().isNotFound());
    }

    @Test
    void investigationAddsEvidenceAndRunsTheCopilot() {
        var alert = SeedData.alertPool().get(2);
        String id = incidents.open(alert).id();

        var analysed = incidents.investigate(id, alert.script()).orElseThrow();

        assertThat(analysed.logs()).hasSize(alert.script().size());
        assertThat(analysed.rootCause()).isEqualTo("ledger");
        assertThat(analysed.timeline().stream().anyMatch(t -> t.actor().equals("copilot"))).isTrue();
        assertThat(analysed.status()).isEqualTo(IncidentStatus.INVESTIGATING);
    }
}
