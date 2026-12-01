package ma.ensa.queueservice.domain;

import ma.ensa.queueservice.web.InternalBookingQueueController.Arrival;
import ma.ensa.queueservice.web.Views.BookingQueue;
import ma.ensa.queueservice.web.Views.PublicQueueView;
import ma.ensa.queueservice.web.Views.WeeklyHoursView;
import ma.ensa.queueservice.web.Views.PublicTicketView;
import ma.ensa.tiko.context.OrganizationStanding;
import ma.ensa.tiko.context.WaitEstimateRequest;
import ma.ensa.tiko.context.TenantContext;
import ma.ensa.tiko.context.TenantDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The customer's side (no account): a queue reached by its QR code, a ticket followed by its id.
 * <p>
 * Every ticket creation asks platform-service for the organization's REAL status at that moment,
 * whatever any token says. An organization that is SUSPENDED, CANCELLED or not yet paid, or a
 * site kept read-only after a downgrade, takes no new ticket, and existing tickets become
 * read-only (they can be followed, not cancelled). The customer gets the same neutral answer,
 * UNAVAILABLE, whatever the reason: it never mentions billing. If the platform cannot answer,
 * nothing is created (fail closed).
 */
@Service
@Transactional
public class PublicQueueService {

    /** No caller: only the row matching the secret being looked up is visible (policy public_lookup). */
    static final TenantContext CUSTOMER = new TenantContext("customer", "", "", "", "CUSTOMER", List.of(), false);

    private final ServiceQueueRepository queues;
    private final TicketRepository tickets;
    private final WeeklyHoursRepository hours;
    private final CheckInProof checkInProof;
    private final WaitEstimationClient estimates;
    private final TenantDatabase tenants;
    private final OrganizationStanding.Source standing;

    public PublicQueueService(ServiceQueueRepository queues, TicketRepository tickets, WeeklyHoursRepository hours, CheckInProof checkInProof, WaitEstimationClient estimates, TenantDatabase tenants, OrganizationStanding.Source standing) {
        this.queues = queues;
        this.tickets = tickets;
        this.hours = hours;
        this.checkInProof = checkInProof;
        this.estimates = estimates;
        this.tenants = tenants;
        this.standing = standing;
    }

    /** The organization and site of one queue, as the customer's ticket is written: that site only. */
    static TenantContext inside(String organizationId, String siteId) {
        return new TenantContext("customer", "", organizationId, "", "CUSTOMER", List.of(siteId), false);
    }

    @Transactional(readOnly = true)
    public PublicQueueView queue(String code) {
        ServiceQueue q = byCode(code);
        boolean available = acceptsNewWork(q.getOrganizationId(), q.getSiteId());
        return tenants.as(inside(q.getOrganizationId(), q.getSiteId()), "", () -> {
            long waiting = tickets.countByQueueIdAndStatus(q.getId(), TicketStatus.WAITING);
            return new PublicQueueView(code, available, q.getName(), available && q.isOpen(), waiting, estimate(q, waiting));
        });
    }

    @Transactional(readOnly = true)
    public BookingQueue bookingQueue(String code) {
        ServiceQueue queue = byCode(code);
        if (!acceptsNewWork(queue.getOrganizationId(), queue.getSiteId())) {
            throw unavailable();
        }
        return tenants.as(inside(queue.getOrganizationId(), queue.getSiteId()), "", () ->
                new BookingQueue(queue.getId(), queue.getOrganizationId(), queue.getSiteId(), queue.getName(),
                        hours.findBySiteIdOrderByDayOfWeekAscOpensAtAsc(queue.getSiteId()).stream()
                                .map(h -> new WeeklyHoursView(h.getDayOfWeek(), h.getOpensAt().toString(), h.getClosesAt().toString()))
                                .toList()));
    }

    public UUID takeForAppointment(Arrival request) {
        return tenants.as(inside(request.organizationId(), request.siteId()), "", () -> {
            ServiceQueue queue = queues.findByIdForUpdate(request.queueId()).orElseThrow(PublicQueueService::notFound);
            var existing = tickets.findByAppointmentId(request.appointmentId());
            if (existing.isPresent()) return existing.get().getId();
            if (!checkInProof.valid(queue.getId(), request.proof(), Instant.now())) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "INVALID_CHECK_IN_CODE");
            }
            if (!queue.isOpen()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "QUEUE_CLOSED");
            }
            if (!acceptsNewWork(queue.getOrganizationId(), queue.getSiteId())) throw unavailable();
            Ticket ticket = new Ticket(queue, queue.nextNumber(), request.name());
            ticket.setCustomerEmail(request.email());
            ticket.linkAppointment(request.appointmentId());
            return tickets.saveAndFlush(ticket).getId();
        });
    }

    public record CatalogEntry(String code, String name, boolean open) {}

    @Transactional(readOnly = true)
    public List<CatalogEntry> catalog(String organizationId) {
        var catalog = new TenantContext("", "", organizationId, "", "PUBLIC_CATALOG", List.of(), false);
        var entries = tenants.as(catalog, "", () -> queues.findByOrganizationIdOrderByNameAscIdAsc(organizationId));
        var siteAccess = new java.util.HashMap<String, Boolean>();
        return entries.stream()
                .filter(queue -> siteAccess.computeIfAbsent(queue.getSiteId(), site -> acceptsNewWork(organizationId, site)))
                .map(queue -> new CatalogEntry(queue.getPublicCode(), queue.getName(), queue.isOpen()))
                .toList();
    }

    public PublicTicketView take(String code, String name) {
        return take(code, name, null);
    }

    public PublicTicketView take(String code, String name, String email) {
        ServiceQueue found = byCode(code);
        if (!acceptsNewWork(found.getOrganizationId(), found.getSiteId())) {
            throw unavailable();
        }
        return tenants.as(inside(found.getOrganizationId(), found.getSiteId()), "", () -> {
            ServiceQueue q = queues.findByIdForUpdate(found.getId()).orElseThrow(PublicQueueService::notFound);
            if (!q.isOpen()) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "QUEUE_CLOSED");
            }
            String customer = name == null || name.isBlank() ? null : name.trim();
            Ticket created = new Ticket(q, q.nextNumber(), customer);
            created.setCustomerEmail(email == null || email.isBlank() ? null : email.trim());
            Ticket ticket = tickets.save(created);
            // write while this organization's context is in force (row-level security), not at commit
            tickets.flush();
            return view(ticket, false);
        });
    }

    @Transactional(readOnly = true)
    public PublicTicketView ticket(UUID id) {
        Ticket found = byId(id);
        boolean readOnly = !standingOrUnknown(found.getOrganizationId(), found.getSiteId()).acceptsNewWork();
        return tenants.as(inside(found.getOrganizationId(), found.getSiteId()), "", () -> view(tickets.findById(id).orElseThrow(PublicQueueService::notFound), readOnly));
    }

    /** Existing tickets of an organization that cannot work are read-only: no cancellation either. */
    public PublicTicketView cancel(UUID id) {
        TicketRepository.TicketLocation found = location(id);
        if (!acceptsNewWork(found.getOrganizationId(), found.getSiteId())) {
            throw unavailable();
        }
        return tenants.as(inside(found.getOrganizationId(), found.getSiteId()), "", () -> {
            Ticket ticket = tickets.findByIdForUpdate(id).orElseThrow(PublicQueueService::notFound);
            ticket.cancel();
            tickets.flush();
            return view(ticket, false);
        });
    }

    public PublicTicketView confirmDeparture(UUID id) {
        TicketRepository.TicketLocation found = location(id);
        if (!acceptsNewWork(found.getOrganizationId(), found.getSiteId())) {
            throw unavailable();
        }
        return tenants.as(inside(found.getOrganizationId(), found.getSiteId()), "", () -> {
            Ticket ticket = tickets.findByIdForUpdate(id).orElseThrow(PublicQueueService::notFound);
            ticket.confirmDeparture();
            tickets.flush();
            return view(ticket, false);
        });
    }

    // ---------------------------------------------------------------- helpers

    private boolean acceptsNewWork(String organizationId, String siteId) {
        try {
            return standing.standing(organizationId, siteId).acceptsNewWork();
        } catch (OrganizationStanding.StandingUnavailableException e) {
            return false;
        }
    }

    private OrganizationStanding standingOrUnknown(String organizationId, String siteId) {
        try {
            return standing.standing(organizationId, siteId);
        } catch (OrganizationStanding.StandingUnavailableException e) {
            return OrganizationStanding.UNKNOWN;
        }
    }

    private ServiceQueue byCode(String code) {
        if (code == null || code.isBlank() || code.length() > 32) {
            throw notFound();
        }
        return tenants.as(CUSTOMER, code, () -> queues.findByPublicCode(code).orElseThrow(PublicQueueService::notFound));
    }

    private TicketRepository.TicketLocation location(UUID id) {
        return tenants.as(CUSTOMER, id.toString(), () -> tickets.findLocationById(id)
                .orElseThrow(PublicQueueService::notFound));
    }

    private Ticket byId(UUID id) {
        return tenants.as(CUSTOMER, id.toString(), () -> tickets.findById(id).orElseThrow(PublicQueueService::notFound));
    }

    private PublicTicketView view(Ticket t, boolean readOnly) {
        ServiceQueue q = t.getQueue();
        long position = t.getStatus() == TicketStatus.WAITING
                ? tickets.countByQueueIdAndStatusAndNumberLessThan(q.getId(), TicketStatus.WAITING, t.getNumber()) + 1 : 0;
        return new PublicTicketView(t.getId(), t.getCode(), t.getStatus(), q.getName(), q.getCounter(), position,
                position == 0 ? 0 : estimate(q, position - 1), t.getCreatedAt(), t.getCalledAt(), readOnly, t.getDepartedAt());
    }

    private long estimate(ServiceQueue queue, long ahead) {
        Instant calledAt = tickets.findByQueueIdAndStatusInOrderByNumberAsc(queue.getId(), QueueService.OCCUPIED).stream()
                .findFirst().map(ticket -> ticket.getServiceStartedAt() == null ? ticket.getCalledAt() : ticket.getServiceStartedAt())
                .orElse(null);
        return estimates.estimate(new WaitEstimateRequest(ahead, queue.getAvgServiceMinutes(), calledAt, Instant.now()));
    }

    /** The one answer a customer gets when the organization cannot take them: no reason given. */
    static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "UNAVAILABLE");
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND");
    }
}
