package ma.ensa.appointmentservice.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

/** Every query here is filtered by row-level security: only the caller's organization and sites. */
public interface AppointmentRepository extends JpaRepository<Appointment, UUID> {

    List<Appointment> findBySiteIdOrderByStartsAtAsc(String siteId);
}
