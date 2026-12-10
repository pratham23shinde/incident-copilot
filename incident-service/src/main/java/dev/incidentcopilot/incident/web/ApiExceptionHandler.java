package dev.incidentcopilot.incident.web;

import dev.incidentcopilot.incident.approval.ApprovalException;
import dev.incidentcopilot.incident.service.IncidentNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice
public class ApiExceptionHandler {

    @ExceptionHandler(IncidentNotFoundException.class)
    public ProblemDetail notFound(IncidentNotFoundException e) {
        return ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, e.getMessage());
    }

    @ExceptionHandler(ApprovalException.class)
    public ProblemDetail approval(ApprovalException e) {
        return ProblemDetail.forStatusAndDetail(e.status(), e.getMessage());
    }
}
