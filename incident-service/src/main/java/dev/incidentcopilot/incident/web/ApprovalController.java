package dev.incidentcopilot.incident.web;

import dev.incidentcopilot.incident.approval.ApprovalService;
import dev.incidentcopilot.incident.model.AuditEntry;
import dev.incidentcopilot.incident.model.ProposedAction;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
public class ApprovalController {

    /** A command an operator or the copilot wants run. The gate decides what happens to it. */
    public record ProposeBody(
            @NotBlank @Size(max = 160) String title,
            @NotBlank @Size(max = 400) String command,
            @NotBlank @Size(max = 60) String service,
            @Size(max = 60) String proposedBy) {
    }

    /** The approver's name, and an optional note that lands in the audit log. */
    public record DecisionBody(
            @Size(max = 60) String approver,
            @Size(max = 160) String reason) {
    }

    private final ApprovalService approvals;

    public ApprovalController(ApprovalService approvals) {
        this.approvals = approvals;
    }

    @PostMapping("/api/incidents/{id}/actions")
    public ProposedAction propose(@PathVariable String id, @Valid @RequestBody ProposeBody body) {
        return approvals.propose(id, new ApprovalService.Proposal(body.title(), body.command(), body.service(), body.proposedBy()));
    }

    @GetMapping("/api/incidents/{id}/actions")
    public List<ProposedAction> forIncident(@PathVariable String id) {
        return approvals.forIncident(id);
    }

    @GetMapping("/api/approvals")
    public List<ProposedAction> list() {
        return approvals.list();
    }

    @GetMapping("/api/approvals/audit")
    public List<AuditEntry> audit() {
        return approvals.audit();
    }

    @PostMapping("/api/approvals/{actionId}/approve")
    public ProposedAction approve(@PathVariable String actionId, @Valid @RequestBody DecisionBody body) {
        return approvals.approve(actionId, body.approver(), body.reason());
    }

    @PostMapping("/api/approvals/{actionId}/reject")
    public ProposedAction reject(@PathVariable String actionId, @Valid @RequestBody DecisionBody body) {
        return approvals.reject(actionId, body.approver(), body.reason());
    }
}
