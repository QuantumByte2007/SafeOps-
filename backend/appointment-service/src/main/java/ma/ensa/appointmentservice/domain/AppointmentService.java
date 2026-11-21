package ma.ensa.appointmentservice.domain;

import ma.ensa.appointmentservice.web.Views.AppointmentView;
import ma.ensa.tiko.context.TenantContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.List;
import java.util.UUID;

import static ma.ensa.tiko.context.TenantContext.AGENT;
import static ma.ensa.tiko.context.TenantContext.MANAGER;
import static ma.ensa.tiko.context.TenantContext.ORG_ADMIN;

/**
 * The appointments of a site, for its staff. Isolation is NOT checked here: PostgreSQL row-level
 * security only lets the caller's organization and sites through (V2). Only the role is checked.
 */
@Service
@Transactional
public class AppointmentService {

    private final AppointmentRepository appointments;

    public AppointmentService(AppointmentRepository appointments) {
        this.appointments = appointments;
    }

    private static void staff() {
        TenantContextHolder.require().requireRole(AGENT, MANAGER, ORG_ADMIN);
    }

    @Transactional(readOnly = true)
    public List<AppointmentView> bySite(String siteId) {
        staff();
        return appointments.findBySiteIdOrderByStartsAtAsc(siteId).stream().map(AppointmentService::toView).toList();
    }

    public AppointmentView complete(UUID id) {
        return close(id, AppointmentStatus.COMPLETED);
    }

    public AppointmentView noShow(UUID id) {
        return close(id, AppointmentStatus.NO_SHOW);
    }

    private AppointmentView close(UUID id, AppointmentStatus outcome) {
        staff();
        // same answer for "does not exist" and "not yours": ids are not to be probed
        Appointment appointment = appointments.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "NOT_FOUND"));
        try {
            appointment.close(outcome);
        } catch (IllegalStateException e) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "INVALID_TRANSITION");
        }
        return toView(appointment);
    }

    static AppointmentView toView(Appointment a) {
        return new AppointmentView(a.getId(), a.getSiteId(), a.getQueueId(), a.getStartsAt(), a.getReason(), a.getStatus(), a.getCreatedAt());
    }
}
