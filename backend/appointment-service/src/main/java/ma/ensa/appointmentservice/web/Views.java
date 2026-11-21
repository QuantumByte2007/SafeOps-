package ma.ensa.appointmentservice.web;

import ma.ensa.appointmentservice.domain.AppointmentStatus;

import java.time.Instant;
import java.util.UUID;

public final class Views {

    private Views() {
    }

    public record AppointmentView(UUID id, String siteId, Long queueId, Instant startsAt, String reason,
                                  AppointmentStatus status, Instant createdAt) {
    }
}
