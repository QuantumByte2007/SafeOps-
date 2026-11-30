package ma.ensa.appointmentservice.web;

import jakarta.validation.Valid;
import ma.ensa.appointmentservice.domain.PublicBookingService;
import ma.ensa.tiko.context.Module;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/citizen/appointments")
public class CitizenAppointmentController {
    private final PublicBookingService bookings;

    public CitizenAppointmentController(PublicBookingService bookings) {
        this.bookings = bookings;
    }

    @Module(Module.NONE)
    @GetMapping
    public List<PublicBookingController.PublicAppointment> mine() {
        return bookings.mine();
    }

    @Module(Module.NONE)
    @PostMapping("/queues/{code}")
    @ResponseStatus(HttpStatus.CREATED)
    public PublicBookingController.PublicAppointment book(@PathVariable String code,
                                                          @Valid @RequestBody PublicBookingController.BookingRequest request) {
        return bookings.bookForCitizen(code, request);
    }

    @Module(Module.NONE)
    @PostMapping("/{id}/cancel")
    public PublicBookingController.PublicAppointment cancel(@PathVariable UUID id) {
        return bookings.cancelOwned(id);
    }

    @Module(Module.NONE)
    @PostMapping("/{id}/check-in")
    public PublicBookingController.PublicAppointment checkIn(@PathVariable UUID id,
            @Valid @RequestBody PublicBookingController.CheckInRequest request) {
        return bookings.checkInOwned(id, request.proof());
    }
}
