package dev.incidentcopilot.incident.approval;

import com.jayway.jsonpath.JsonPath;
import dev.incidentcopilot.incident.model.IncidentStatus;
import dev.incidentcopilot.incident.seed.SeedData;
import dev.incidentcopilot.incident.service.IncidentService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** Opens incidents, so it gets a context of its own and cannot change the counts other tests read. */
@SpringBootTest(properties = "incident.simulator.enabled=false")
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class ApprovalApiTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    IncidentService incidents;

    /** A fresh incident per test, so these tests never depend on the seeded incidents' state. */
    private String freshIncident() {
        return incidents.open(SeedData.alertPool().get(0)).id(); // services: inventory, postgres-orders
    }

    private String propose(String incidentId, String title, String command, String service, String by) throws Exception {
        MvcResult result = mvc.perform(post("/api/incidents/" + incidentId + "/actions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"" + title + "\",\"command\":\"" + command
                                + "\",\"service\":\"" + service + "\",\"proposedBy\":\"" + by + "\"}"))
                .andExpect(status().isOk())
                .andReturn();
        return JsonPath.read(result.getResponse().getContentAsString(), "$.id");
    }

    @Test
    void outOfScopeCommandIsBlockedAndLoggedNotQueued() throws Exception {
        String incident = freshIncident();
        String id = propose(incident, "Scale recommendations", "kubectl scale deploy/recommendations --replicas=0",
                "recommendations", "Ravi");

        mvc.perform(get("/api/incidents/" + incident + "/actions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id))
                .andExpect(jsonPath("$[0].state").value("BLOCKED"))
                .andExpect(jsonPath("$[0].decidedBy").value("policy"));
        mvc.perform(get("/api/approvals/audit"))
                .andExpect(jsonPath("$[?(@.actionId == '" + id + "')].event").value(org.hamcrest.Matchers.hasItem("blocked")));
    }

    @Test
    void lowRiskInScopeCommandIsClearedWithoutAPerson() throws Exception {
        String incident = freshIncident();
        propose(incident, "List pods", "kubectl get pods -n commerce", "inventory", "Ravi");

        mvc.perform(get("/api/incidents/" + incident + "/actions"))
                .andExpect(jsonPath("$[0].state").value("APPROVED"))
                .andExpect(jsonPath("$[0].decidedBy").value("policy"));
    }

    @Test
    void highRiskCommandWaitsForANamedPersonWhoIsNotTheRequester() throws Exception {
        String incident = freshIncident();
        String id = propose(incident, "Roll back inventory", "helm rollback inventory 0", "inventory", "Ravi");

        mvc.perform(post("/api/approvals/" + id + "/approve")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"Ravi\"}"))
                .andExpect(status().isConflict());
        mvc.perform(post("/api/approvals/" + id + "/approve")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"copilot\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(post("/api/approvals/" + id + "/approve")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"Asha\",\"reason\":\"Error rate confirmed\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("APPROVED"))
                .andExpect(jsonPath("$.decidedBy").value("Asha"))
                .andExpect(jsonPath("$.reason").value("Error rate confirmed"));

        mvc.perform(get("/api/incidents/" + incident))
                .andExpect(jsonPath("$.timeline[-1:].text").value(org.hamcrest.Matchers.hasItem("Approved: Roll back inventory")))
                .andExpect(jsonPath("$.timeline[-1:].actor").value(org.hamcrest.Matchers.hasItem("Asha")));
        mvc.perform(post("/api/approvals/" + id + "/reject")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"Asha\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void rejectedActionStaysRejectedAndIsAudited() throws Exception {
        String incident = freshIncident();
        String id = propose(incident, "Restart inventory", "kubectl -n supply rollout restart deploy/inventory", "inventory", "Ravi");

        mvc.perform(post("/api/approvals/" + id + "/reject")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"Asha\",\"reason\":\"Wait for the deploy to finish\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.state").value("REJECTED"));
        mvc.perform(get("/api/approvals/audit"))
                .andExpect(jsonPath("$[?(@.actionId == '" + id + "')].event").value(org.hamcrest.Matchers.hasItem("rejected")));
    }

    @Test
    void unknownActionIsNotFound() throws Exception {
        mvc.perform(post("/api/approvals/ACT-9999/approve")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"approver\":\"Asha\"}"))
                .andExpect(status().isNotFound());
    }

    @Test
    void resolvedIncidentAcceptsNoNewActions() throws Exception {
        String incident = freshIncident();
        incidents.changeStatus(incident, IncidentStatus.RESOLVED, "Done", "Asha");

        mvc.perform(post("/api/incidents/" + incident + "/actions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"title\":\"Late\",\"command\":\"kubectl get pods\",\"service\":\"inventory\"}"))
                .andExpect(status().isConflict());
    }

    @Test
    void seededGateShowsAnOutOfScopeBlockAndAPendingRollback() throws Exception {
        mvc.perform(get("/api/approvals"))
                .andExpect(jsonPath("$[?(@.service == 'recommendations')].state").value(org.hamcrest.Matchers.hasItem("BLOCKED")))
                .andExpect(jsonPath("$[?(@.command == 'helm rollback checkout-api 0')].state").value(org.hamcrest.Matchers.hasItem("AWAITING_APPROVAL")));
    }
}
