package ma.ensa.queueservice.web;

import ma.ensa.queueservice.domain.PublicQueueService;
import ma.ensa.tiko.context.Module;
import ma.ensa.tiko.context.TenantContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
public class InternalBookingQueueController {

    private final PublicQueueService queues;

    public InternalBookingQueueController(PublicQueueService queues) {
        this.queues = queues;
    }

    @Module(Module.NONE)
    @GetMapping("/internal/booking-queue")
    public Views.BookingQueue bookingQueue(@RequestParam String code) {
        requireAppointmentService();
        return queues.bookingQueue(code);
    }

    public record Arrival(@NotNull UUID appointmentId, @NotNull Long queueId, @NotBlank String organizationId,
                          @NotBlank String siteId, String name, String email, @NotBlank @Size(max = 64) String proof) {}

    @Module(Module.NONE)
    @PostMapping("/internal/appointment-arrivals")
    public java.util.Map<String, UUID> arrive(@Valid @RequestBody Arrival request) {
        String caller = TenantContextHolder.require().subject();
        if (!"ticket-service".equals(caller) && !"appointment-service".equals(caller)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "FORBIDDEN");
        }
        return java.util.Map.of("ticketId", queues.takeForAppointment(request));
    }

    private static void requireAppointmentService() {
        if (!"appointment-service".equals(TenantContextHolder.require().subject())) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "FORBIDDEN");
        }
    }
}
