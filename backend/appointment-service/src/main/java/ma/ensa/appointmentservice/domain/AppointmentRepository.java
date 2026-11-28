package ma.ensa.appointmentservice.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

/** Every query here is filtered by row-level security: only the caller's organization and sites. */
public interface AppointmentRepository extends JpaRepository<Appointment, UUID> {

    List<Appointment> findBySiteIdOrderByStartsAtAsc(String siteId);

    List<Appointment> findAllByOrderByStartsAtAsc();

    /** For the reminder job only (REMINDER_JOB context): booked, with an e-mail, not reminded yet, starting soon. */
    List<Appointment> findByStatusAndReminderSentAtIsNullAndCustomerEmailIsNotNullAndStartsAtBetween(
            AppointmentStatus status, java.time.Instant from, java.time.Instant to);
}
