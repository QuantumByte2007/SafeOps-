package ma.ensa.appointmentservice.domain;

import ma.ensa.tiko.context.ContextSigner;
import ma.ensa.tiko.context.TenantContext;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.server.ResponseStatusException;

import java.time.Duration;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;

@Component
public class BookingQueueClient {
    private static final String PATH = "/internal/booking-queue";
    private final ContextSigner signer;
    private final RestClient http;
    private final RestClient tickets;

    public BookingQueueClient(ContextSigner signer, @Value("${tiko.queue.url}") String queueUrl,
                              @Value("${tiko.ticket.url:}") String ticketUrl) {
        this.signer = signer;
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(2));
        factory.setReadTimeout(Duration.ofSeconds(3));
        this.http = RestClient.builder().baseUrl(queueUrl).requestFactory(factory).build();
        this.tickets = ticketUrl.isBlank() ? http : RestClient.builder().baseUrl(ticketUrl).requestFactory(factory).build();
    }

    public record Hours(int dayOfWeek, LocalTime opensAt, LocalTime closesAt) {}
    public record CapacityStation(UUID id, List<Long> queueIds, LocalTime opensAt, LocalTime closesAt) {
        public CapacityStation(UUID id, List<Long> queueIds) { this(id, queueIds, null, null); }
    }
    /**
     * A service's queue as booking sees it. Its administrator's rules: the slot length (null: the
     * duration), the places per slot (null: what the counters can take) and the booking window, in
     * days from today (0: the same day).
     */
    public record BookingQueue(Long id, String organizationId, String siteId, String name, List<Hours> hours,
                        Integer durationMinutes, String color, List<CapacityStation> capacity,
                        Integer slotMinutes, Integer placesPerSlot, Integer bookingFromDays, Integer bookingMaxDays) {
        BookingQueue(Long id, String organizationId, String siteId, String name, List<Hours> hours, Integer durationMinutes) {
            this(id, organizationId, siteId, name, hours, durationMinutes, null, List.of());
        }
        public BookingQueue(Long id, String organizationId, String siteId, String name, List<Hours> hours,
                            Integer durationMinutes, String color, List<CapacityStation> capacity) {
            this(id, organizationId, siteId, name, hours, durationMinutes, color, capacity, null, null, null, null);
        }
        public BookingQueue {
            capacity = capacity == null ? List.of() : List.copyOf(capacity);
            bookingFromDays = bookingFromDays == null ? 0 : bookingFromDays;
            bookingMaxDays = bookingMaxDays == null ? 30 : bookingMaxDays;
        }
        int duration() { return durationMinutes == null ? 30 : durationMinutes; }
        /** The step between two slots. */
        int slot() { return slotMinutes != null ? slotMinutes : duration(); }
    }

    public BookingQueue getForStaff(long id, String organization, String site) {
        String path = "/internal/staff-booking-queue";
        var headers = signer.sign(TenantContext.service("appointment-service"), "GET", path);
        try {
            var result = http.get().uri(builder -> builder.path(path).queryParam("id", id)
                            .queryParam("organization", organization).queryParam("site", site).build())
                    .headers(target -> headers.forEach(target::set)).retrieve().body(BookingQueue.class);
            if (result != null) return result;
        } catch (org.springframework.web.client.RestClientResponseException failure) {
            if (failure.getStatusCode().value() == 404) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND");
        } catch (org.springframework.web.client.RestClientException ignored) {
            // Booking depends on a valid capacity snapshot.
        }
        throw unavailable();
    }

    BookingQueue get(String code) {
        if (code == null || code.isBlank() || code.length() > 32) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND");
        }
        var headers = signer.sign(TenantContext.service("appointment-service"), "GET", PATH);
        try {
            BookingQueue queue = http.get()
                    .uri(builder -> builder.path(PATH).queryParam("code", "{code}").build(code))
                    .headers(target -> headers.forEach(target::set))
                    .retrieve().body(BookingQueue.class);
            if (queue == null) throw unavailable();
            return queue;
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 404) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND");
            }
            throw unavailable();
        } catch (RestClientException e) {
            throw unavailable();
        }
    }

    private record Arrival(UUID appointmentId, Long queueId, String organizationId, String siteId,
                           String name, String email, String proof, String operatorSubject, String ownerSubject) {}
    private record ArrivalResult(UUID ticketId) {}

    UUID arrive(Appointment booking, String proof, String operator) {
        String path = "/internal/appointment-arrivals";
        var headers = signer.sign(TenantContext.service("appointment-service"), "POST", path);
        var input = new Arrival(booking.getId(), booking.getQueueId(), booking.getOrganizationId(), booking.getSiteId(),
                booking.getCustomerName(), booking.getCustomerEmail(), proof, operator, booking.getOwnerSubject());
        try {
            ArrivalResult result = tickets.post().uri(path).headers(target -> headers.forEach(target::set))
                    .body(input).retrieve().body(ArrivalResult.class);
            if (result == null || result.ticketId() == null) throw unavailable();
            return result.ticketId();
        } catch (RestClientResponseException e) {
            if (e.getStatusCode().value() == 409) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "CHECK_IN_REFUSED");
            }
            throw unavailable();
        } catch (RestClientException e) {
            throw unavailable();
        }
    }

    public record CheckedIn(UUID appointmentId, UUID ticketId, String organizationId, String siteId) {}
    public record Outcome(UUID appointmentId, String status) {}
    private record OutcomesRequest(List<CheckedIn> tickets) {}

    /** How the tickets of these checked-in appointments ended; those still live are left out. */
    List<Outcome> outcomes(List<CheckedIn> checkedIn) {
        String path = "/internal/appointment-outcomes";
        var headers = signer.sign(TenantContext.service("appointment-service"), "POST", path);
        Outcome[] result = http.post().uri(path).headers(target -> headers.forEach(target::set))
                .body(new OutcomesRequest(checkedIn)).retrieve().body(Outcome[].class);
        return result == null ? List.of() : List.of(result);
    }

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "UNAVAILABLE");
    }
}
