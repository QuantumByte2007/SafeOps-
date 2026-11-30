package ma.ensa.appointmentservice.domain;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Set;
import java.util.stream.Collectors;

@Component
public class SlotCapacity {
    static final long SLOT_SECONDS = 30 * 60;

    private final AppointmentRepository appointments;
    private final JdbcTemplate jdbc;

    public SlotCapacity(AppointmentRepository appointments, JdbcTemplate jdbc) {
        this.appointments = appointments;
        this.jdbc = jdbc;
    }

    static Instant slotAt(Instant time) {
        return Instant.ofEpochSecond(Math.floorDiv(time.getEpochSecond(), SLOT_SECONDS) * SLOT_SECONDS);
    }

    Set<Instant> occupied(Long queueId, Instant from, Instant to) {
        return appointments.findByQueueIdAndStatusAndStartsAtGreaterThanEqualAndStartsAtLessThan(
                        queueId, AppointmentStatus.BOOKED, from, to).stream()
                .map(appointment -> slotAt(appointment.getStartsAt())).collect(Collectors.toSet());
    }

    /** Must be called inside the same transaction that inserts the appointment. */
    void reserve(String organizationId, String siteId, Long queueId, Instant startsAt) {
        Instant start = slotAt(startsAt);
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> {},
                organizationId + "/" + siteId + "/" + queueId + "/" + start);
        if (occupied(queueId, start, start.plusSeconds(SLOT_SECONDS)).contains(start)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "SLOT_UNAVAILABLE");
        }
    }
}
