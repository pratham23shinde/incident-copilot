package dev.incidentcopilot.incident.model;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;

public final class Times {

    private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneId.systemDefault());
    private static final DateTimeFormatter HH_MM_SS = DateTimeFormatter.ofPattern("HH:mm:ss").withZone(ZoneId.systemDefault());

    private Times() {
    }

    public static String hhmm(Instant instant) {
        return HH_MM.format(instant);
    }

    public static String hhmmss(Instant instant) {
        return HH_MM_SS.format(instant);
    }
}
