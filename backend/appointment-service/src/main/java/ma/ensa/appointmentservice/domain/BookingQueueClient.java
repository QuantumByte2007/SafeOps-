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

    record Hours(int dayOfWeek, LocalTime opensAt, LocalTime closesAt) {}
    record BookingQueue(Long id, String organizationId, String siteId, String name, List<Hours> hours) {}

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
                           String name, String email, String proof) {}
    private record ArrivalResult(UUID ticketId) {}

    UUID arrive(Appointment booking, String proof) {
        String path = "/internal/appointment-arrivals";
        var headers = signer.sign(TenantContext.service("appointment-service"), "POST", path);
        var input = new Arrival(booking.getId(), booking.getQueueId(), booking.getOrganizationId(), booking.getSiteId(),
                booking.getCustomerName(), booking.getCustomerEmail(), proof);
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

    private static ResponseStatusException unavailable() {
        return new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "UNAVAILABLE");
    }
}
