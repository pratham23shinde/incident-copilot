package dev.incidentcopilot.incident.approval;

import org.springframework.http.HttpStatus;

/** A refused request: unknown action (404), a decision the gate does not allow (409), or bad input (400). */
public class ApprovalException extends RuntimeException {

    private final HttpStatus status;

    public ApprovalException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus status() {
        return status;
    }
}
