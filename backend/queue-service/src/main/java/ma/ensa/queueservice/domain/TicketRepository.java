package ma.ensa.queueservice.domain;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Every query here is filtered by row-level security: only the caller's organization and sites. */
public interface TicketRepository extends JpaRepository<Ticket, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select t from Ticket t where t.id = :id")
    Optional<Ticket> findByIdForUpdate(@Param("id") UUID id);

    List<Ticket> findByQueueIdAndStatusOrderByNumberAsc(Long queueId, TicketStatus status);

    Optional<Ticket> findFirstByQueueIdAndStatusOrderByNumberAsc(Long queueId, TicketStatus status);

    @Query("select t.queue.id from Ticket t where t.id = :id")
    Optional<Long> findQueueId(@Param("id") UUID id);

    Optional<Ticket> findByAppointmentId(UUID appointmentId);

    interface TicketLocation {
        String getOrganizationId();
        String getSiteId();
    }

    Optional<TicketLocation> findLocationById(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<Ticket> findFirstForUpdateByQueueIdAndStatusOrderByNumberAsc(Long queueId, TicketStatus status);

    long countByQueueIdAndStatus(Long queueId, TicketStatus status);

    long countByStatus(TicketStatus status);

    List<Ticket> findByCreatedAtBetweenOrderByCreatedAtAsc(java.time.Instant from, java.time.Instant to);

    List<Ticket> findByQueueIdAndStatusInOrderByNumberAsc(Long queueId, List<TicketStatus> statuses);

    boolean existsByQueueId(Long queueId);

    List<Ticket> findBySiteIdAndCreatedAtBetweenOrderByCreatedAtAsc(String siteId, java.time.Instant from, java.time.Instant to);

    List<Ticket> findAllByOrderByCreatedAtAsc();

    // people still ahead of a waiting ticket
    long countByQueueIdAndStatusAndNumberLessThan(Long queueId, TicketStatus status, int number);
}
