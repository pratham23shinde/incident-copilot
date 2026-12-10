package dev.incidentcopilot.incident.approval;

import dev.incidentcopilot.incident.model.Incident;
import dev.incidentcopilot.incident.model.Risk;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * The rules the gate applies before any command reaches a person. Kept as plain functions
 * so the rules can be read and tested without the rest of the service.
 *
 * <ul>
 *   <li>Scope: a command may only touch a service the incident already lists. Anything else is blocked.</li>
 *   <li>Risk: read from the command text. Anything that removes, rolls back or drains is HIGH.</li>
 *   <li>Low-risk, in-scope commands are cleared automatically; everything else waits for a named person.</li>
 * </ul>
 */
public final class ApprovalPolicy {

    private static final Pattern HIGH = Pattern.compile(
            "rollback|delete|\\bdrop\\b|truncate|replicas=0|--force|grace-period=0", Pattern.CASE_INSENSITIVE);
    private static final Pattern MEDIUM = Pattern.compile(
            "rollout restart|\\brestart\\b|\\bscale\\b|helm upgrade|kubectl apply|\\breplay\\b|\\balter\\b|\\bupdate\\b",
            Pattern.CASE_INSENSITIVE);

    private ApprovalPolicy() {
    }

    public static Risk classify(String command) {
        if (HIGH.matcher(command).find()) return Risk.HIGH;
        if (MEDIUM.matcher(command).find()) return Risk.MEDIUM;
        return Risk.LOW;
    }

    /** True when the service is one the incident already lists. */
    public static boolean inScope(Incident incident, String service) {
        String wanted = service.trim().toLowerCase(Locale.ROOT);
        return incident.services().stream().anyMatch(s -> s.toLowerCase(Locale.ROOT).equals(wanted));
    }

    /** Only a low-risk command that is in scope skips the human step. */
    public static boolean autoApprove(Risk risk, boolean inScope) {
        return inScope && risk == Risk.LOW;
    }
}
