package ma.ensa.appointmentservice.domain;

import ma.ensa.appointmentservice.web.PublicBookingController.Booking;
import ma.ensa.appointmentservice.web.PublicBookingController.BookingRequest;
import ma.ensa.appointmentservice.web.PublicBookingController.PublicAppointment;
import ma.ensa.appointmentservice.web.PublicBookingController.Slots;
import ma.ensa.tiko.context.OrganizationEmailNotice;
import ma.ensa.tiko.context.TenantContext;
import org.springframework.context.ApplicationEventPublisher;
import ma.ensa.tiko.context.TenantDatabase;
import ma.ensa.tiko.context.TenantContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
@Transactional
public class PublicBookingService {
    private static final ZoneId ZONE = ZoneId.of("Africa/Casablanca");
    private static final TenantContext LOOKUP = inside("", "");
    private final BookingQueueClient queues;
    private final AppointmentRepository appointments;
    private final SlotCapacity capacity;
    private final TenantDatabase tenants;
    private final ApplicationEventPublisher events;

    public PublicBookingService(BookingQueueClient queues, AppointmentRepository appointments, SlotCapacity capacity,
                                TenantDatabase tenants, ApplicationEventPublisher events) {
        this.queues = queues;
        this.appointments = appointments;
        this.capacity = capacity;
        this.tenants = tenants;
        this.events = events;
    }

    @Transactional(readOnly = true)
    public Slots slots(String code, LocalDate day) {
        var queue = queues.get(code);
        Instant now = Instant.now();
        validateDate(day, now);
        Instant from = day.atStartOfDay(ZONE).toInstant();
        Instant to = day.plusDays(1).atStartOfDay(ZONE).toInstant();
        return tenants.as(inside(queue.organizationId(), queue.siteId()), "", () -> {
            var booked = capacity.occupied(queue.id(), from, to);
            var available = scheduled(queue, day, now).stream().filter(slot -> !booked.contains(slot)).toList();
            return new Slots(queue.name(), available);
        });
    }

    public Booking book(String code, BookingRequest request) {
        return book(code, request, null);
    }

    public PublicAppointment bookForCitizen(String code, BookingRequest request) {
        return book(code, request, citizen()).appointment();
    }

    private Booking book(String code, BookingRequest request, TenantContext owner) {
        var queue = queues.get(code);
        Instant now = Instant.now();
        LocalDate day = request.startsAt().atZone(ZONE).toLocalDate();
        validateDate(day, now);
        if (!scheduled(queue, day, now).contains(request.startsAt())) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "SLOT_UNAVAILABLE");
        }
        return tenants.as(inside(queue.organizationId(), queue.siteId()), "", () -> {
            capacity.reserve(queue.organizationId(), queue.siteId(), queue.id(), request.startsAt());
            Appointment appointment = new Appointment(queue.organizationId(), queue.siteId(), queue.id(),
                    request.startsAt(), request.reason().strip(), request.name().strip());
            appointment.setCustomerEmail(request.email().strip());
            appointment.setBookedServiceName(queue.name());
            UUID token = null;
            if (owner == null) {
                token = appointment.issueBookingToken();
            } else {
                appointment.assignCitizen(owner.subject());
            }
            appointments.saveAndFlush(appointment);
            var localTime = appointment.getStartsAt().atZone(ZONE)
                    .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy 'à' HH:mm"));
            events.publishEvent(new OrganizationEmailNotice(queue.organizationId(), appointment.getCustomerEmail(),
                    "Votre rendez-vous Tiko est confirmé",
                    queue.name() + " : " + localTime + " (heure de Casablanca). "
                            + (owner == null ? "Conservez votre lien privé de réservation." : "Retrouvez le rendez-vous dans votre espace citoyen.")));
            return new Booking(token, view(appointment));
        });
    }

    @Transactional(readOnly = true)
    public PublicAppointment find(String token) {
        var location = location(token);
        return tenants.as(inside(location.getOrganizationId(), location.getSiteId()), "", () ->
                view(appointments.findById(location.getId()).orElseThrow(PublicBookingService::notFound)));
    }

    @Transactional(readOnly = true)
    public List<PublicAppointment> mine() {
        return appointments.findByOwnerSubjectOrderByStartsAtDesc(citizen().subject()).stream()
                .map(PublicBookingService::view).toList();
    }

    public PublicAppointment cancel(String token) {
        return cancel(location(token));
    }

    public PublicAppointment cancelOwned(UUID id) {
        return cancel(ownedLocation(id));
    }

    private PublicAppointment cancel(AppointmentRepository.BookingLocation location) {
        return tenants.as(inside(location.getOrganizationId(), location.getSiteId()), "", () -> {
            Appointment appointment = appointments.findByIdForUpdate(location.getId()).orElseThrow(PublicBookingService::notFound);
            if (appointment.getStatus() != AppointmentStatus.CANCELLED) {
                if (appointment.getTicketId() != null || !appointment.getStartsAt().isAfter(Instant.now())
                        || appointment.getStatus() != AppointmentStatus.BOOKED) {
                    throw new ResponseStatusException(HttpStatus.CONFLICT, "INVALID_TRANSITION");
                }
                appointment.close(AppointmentStatus.CANCELLED);
                appointments.flush();
            }
            return view(appointment);
        });
    }

    public PublicAppointment checkIn(String token, String proof) {
        return checkIn(location(token), proof);
    }

    public PublicAppointment checkInOwned(UUID id, String proof) {
        return checkIn(ownedLocation(id), proof);
    }

    private PublicAppointment checkIn(AppointmentRepository.BookingLocation location, String proof) {
        return tenants.as(inside(location.getOrganizationId(), location.getSiteId()), "", () -> {
            Appointment booking = appointments.findByIdForUpdate(location.getId()).orElseThrow(PublicBookingService::notFound);
            if (booking.getTicketId() != null) return view(booking);
            Instant now = Instant.now();
            if (booking.getStatus() != AppointmentStatus.BOOKED
                    || now.isBefore(booking.getStartsAt().minusSeconds(15 * 60))
                    || now.isAfter(booking.getStartsAt().plusSeconds(15 * 60))) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "CHECK_IN_WINDOW");
            }
            booking.linkTicket(queues.arrive(booking, proof));
            appointments.flush();
            return view(booking);
        });
    }

    private AppointmentRepository.BookingLocation ownedLocation(UUID id) {
        return appointments.findLocationByIdAndOwnerSubject(id, citizen().subject())
                .orElseThrow(PublicBookingService::notFound);
    }

    private static TenantContext citizen() {
        return TenantContextHolder.require().requireCitizen();
    }

    private AppointmentRepository.BookingLocation location(String token) {
        if (token.matches("[A-Za-z0-9_-]{43}")) {
            String hash = legacyTokenHash(token);
            return tenants.as(LOOKUP, hash, () ->
                    appointments.findLocationByLegacyManageHash(hash).orElseThrow(PublicBookingService::notFound));
        }
        if (!token.matches("(?i)[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}")) throw notFound();
        UUID id = UUID.fromString(token);
        return tenants.as(LOOKUP, id.toString(), () ->
                appointments.findLocationByBookingToken(id).orElseThrow(PublicBookingService::notFound));
    }

    private static String legacyTokenHash(String token) {
        try {
            return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }

    static List<Instant> scheduled(BookingQueueClient.BookingQueue queue, LocalDate day, Instant now) {
        var result = new ArrayList<Instant>();
        for (var hours : queue.hours()) {
            if (hours.dayOfWeek() != day.getDayOfWeek().getValue()) continue;
            Instant open = day.atTime(hours.opensAt()).atZone(ZONE).toInstant();
            Instant close = day.atTime(hours.closesAt()).atZone(ZONE).toInstant();
            Instant start = SlotCapacity.slotAt(open);
            if (start.isBefore(open)) start = start.plusSeconds(SlotCapacity.SLOT_SECONDS);
            for (; !start.plusSeconds(SlotCapacity.SLOT_SECONDS).isAfter(close); start = start.plusSeconds(SlotCapacity.SLOT_SECONDS)) {
                if (start.isAfter(now)) result.add(start);
            }
        }
        return result;
    }

    private static void validateDate(LocalDate day, Instant now) {
        LocalDate today = now.atZone(ZONE).toLocalDate();
        if (day.isBefore(today) || day.isAfter(today.plusDays(30))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "INVALID");
        }
    }

    private static TenantContext inside(String org, String site) {
        return new TenantContext("customer", "", org, "", "CUSTOMER", List.of(site), false);
    }

    private static PublicAppointment view(Appointment appointment) {
        return new PublicAppointment(appointment.getId(), appointment.getStartsAt(), appointment.getStatus(), appointment.getTicketId(),
                appointment.getBookedServiceName());
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND");
    }
}
