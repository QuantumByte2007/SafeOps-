package ma.ensa.appointmentservice.domain;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;

@Component
public class SlotCapacity {
    static final long SLOT_SECONDS = 30 * 60;

    private final AppointmentRepository appointments;
    private final JdbcTemplate jdbc;
    private final ma.ensa.tiko.context.TenantDatabase tenants;

    public SlotCapacity(AppointmentRepository appointments, JdbcTemplate jdbc, ma.ensa.tiko.context.TenantDatabase tenants) {
        this.appointments = appointments;
        this.jdbc = jdbc;
        this.tenants = tenants;
    }

    static Instant slotAt(Instant time) {
        return Instant.ofEpochSecond(Math.floorDiv(time.getEpochSecond(), SLOT_SECONDS) * SLOT_SECONDS);
    }

    record Window(Instant start, Instant end) {
        boolean overlaps(Instant candidate, int minutes) {
            return start.isBefore(candidate.plusSeconds(minutes * 60L)) && candidate.isBefore(end);
        }
    }

    List<SharedBookingCapacity.Booking> workload(BookingQueueClient.BookingQueue queue, Instant from, Instant to) {
        if (queue.capacity().isEmpty() || queue.placesPerSlot() != null) {
            return appointments.findByQueueIdAndStatusAndStartsAtGreaterThanEqualAndStartsAtLessThan(
                    queue.id(), AppointmentStatus.BOOKED, from.minusSeconds(240 * 60L), to)
                    .stream().map(SlotCapacity::capacityBooking).toList();
        }
        var scope = new ma.ensa.tiko.context.TenantContext("appointment-service", "", queue.organizationId(), "",
                "CAPACITY_READER", List.of(), true);
        return tenants.as(scope, "", () -> appointments.findByStatusAndStartsAtGreaterThanEqualAndStartsAtLessThan(
                        AppointmentStatus.BOOKED, from.minusSeconds(240 * 60L), to).stream()
                .map(SlotCapacity::capacityBooking)
                .toList());
    }

    private static SharedBookingCapacity.Booking capacityBooking(Appointment row) {
        return new SharedBookingCapacity.Booking(row.getQueueId(), new Window(row.getStartsAt(),
                row.getStartsAt().plusSeconds(row.getExpectedDurationMinutes() * 60L)), row.getId());
    }

    boolean canFit(BookingQueueClient.BookingQueue queue, List<SharedBookingCapacity.Booking> booked, Instant startsAt) {
        if (queue.placesPerSlot() != null) {
            // the administrator's places per slot: that many appointments of this service start in the slot
            Instant end = startsAt.plusSeconds(queue.slot() * 60L);
            long taken = booked.stream().filter(row -> queue.id().equals(row.queueId())
                    && !row.window().start().isBefore(startsAt) && row.window().start().isBefore(end)).count();
            return taken < queue.placesPerSlot();
        }
        var candidate = new SharedBookingCapacity.Booking(queue.id(),
                new Window(startsAt, startsAt.plusSeconds(queue.duration() * 60L)));
        return SharedBookingCapacity.fits(queue.capacity(), booked, candidate);
    }

    void reserve(BookingQueueClient.BookingQueue queue, Instant startsAt) { reserve(queue, startsAt, null); }

    /**
     * One appointment a day per customer for the same service of the organization: another one that
     * day (any not cancelled: booked, completed or missed) refuses the booking or the move. The customer
     * is the citizen account or the e-mail address; a staff booking with neither is not checked. Runs
     * after {@link #reserve}, under the organization's lock, so two requests cannot both pass.
     */
    void requireOnlyOneThatDay(BookingQueueClient.BookingQueue queue, Instant startsAt, String ownerSubject, String email,
                               java.util.UUID exclude) {
        String owner = ownerSubject == null || ownerSubject.isBlank() ? null : ownerSubject;
        String address = email == null || email.isBlank() ? null : email.strip();
        if (owner == null && address == null) return;
        var zone = ma.ensa.tiko.context.TikoTime.ZONE;
        var day = startsAt.atZone(zone).toLocalDate();
        Long others = jdbc.queryForObject("""
                SELECT count(*) FROM appointment
                WHERE organization_id = ? AND queue_id = ? AND status <> 'CANCELLED'
                  AND starts_at >= ? AND starts_at < ? AND id IS DISTINCT FROM CAST(? AS uuid)
                  AND (owner_subject = CAST(? AS varchar) OR lower(customer_email) = lower(CAST(? AS varchar)))""", Long.class,
                queue.organizationId(), queue.id(),
                java.sql.Timestamp.from(day.atStartOfDay(zone).toInstant()), java.sql.Timestamp.from(day.plusDays(1).atStartOfDay(zone).toInstant()),
                exclude == null ? null : exclude.toString(), owner, address);
        if (others != null && others > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "ALREADY_BOOKED_THAT_DAY");
        }
    }

    void reserve(BookingQueueClient.BookingQueue queue, Instant startsAt, java.util.UUID exclude) {
        jdbc.query("select pg_advisory_xact_lock(hashtextextended(?, 0))", rs -> {}, queue.organizationId());
        var day = startsAt.atZone(ma.ensa.tiko.context.TikoTime.ZONE).toLocalDate();
        var zone = ma.ensa.tiko.context.TikoTime.ZONE;
        var bookings = workload(queue, day.atStartOfDay(zone).toInstant(), day.plusDays(1).atStartOfDay(zone).toInstant());
        if (!canFit(queue, bookings.stream().filter(booking -> exclude == null || !exclude.equals(booking.id())).toList(), startsAt)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "SLOT_UNAVAILABLE");
        }
    }

}
