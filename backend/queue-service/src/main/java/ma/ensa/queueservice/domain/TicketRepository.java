package ma.ensa.queueservice.domain;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Every query here is filtered by row-level security: only the caller's organization and sites. */
public interface TicketRepository extends JpaRepository<Ticket, UUID> {

    List<Ticket> findByQueueIdAndStatusOrderByNumberAsc(Long queueId, TicketStatus status);

    Optional<Ticket> findFirstByQueueIdAndStatusOrderByNumberAsc(Long queueId, TicketStatus status);

    long countByQueueIdAndStatus(Long queueId, TicketStatus status);

    boolean existsByQueueId(Long queueId);

    // people still ahead of a waiting ticket
    long countByQueueIdAndStatusAndNumberLessThan(Long queueId, TicketStatus status, int number);
}
