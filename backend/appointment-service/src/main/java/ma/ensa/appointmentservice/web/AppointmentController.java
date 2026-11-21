package ma.ensa.appointmentservice.web;

import ma.ensa.appointmentservice.domain.AppointmentService;
import ma.ensa.appointmentservice.web.Views.AppointmentView;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * Staff endpoints, reached through the api-gateway only (signed caller context, see tiko-context).
 * Booking by e-mail with a management link is a public flow that comes with step 2B.
 */
@RestController
@RequestMapping("/api/appointments")
public class AppointmentController {

    private final AppointmentService service;

    public AppointmentController(AppointmentService service) {
        this.service = service;
    }

    @GetMapping
    public List<AppointmentView> bySite(@RequestParam String siteId) {
        return service.bySite(siteId);
    }

    @PostMapping
    @org.springframework.web.bind.annotation.ResponseStatus(org.springframework.http.HttpStatus.CREATED)
    public AppointmentView book(@jakarta.validation.Valid @org.springframework.web.bind.annotation.RequestBody Views.BookRequest request) {
        return service.book(request);
    }

    @PostMapping("/{id}/complete")
    public AppointmentView complete(@PathVariable UUID id) {
        return service.complete(id);
    }

    @PostMapping("/{id}/no-show")
    public AppointmentView noShow(@PathVariable UUID id) {
        return service.noShow(id);
    }
}
