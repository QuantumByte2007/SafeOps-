package ma.ensa.appointmentservice.domain;

import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PublicBookingScheduleTest {
    @Test
    void slotsRespectAgencyHoursAndExcludeElapsedOrPartialIntervals() {
        LocalDate monday = LocalDate.parse("2026-12-07");
        var queue = new BookingQueueClient.BookingQueue(1L, "org", "site", "Accueil",
                List.of(new BookingQueueClient.Hours(1, LocalTime.of(9, 10), LocalTime.of(11, 10)),
                        new BookingQueueClient.Hours(2, LocalTime.of(9, 0), LocalTime.of(11, 0))));
        assertEquals(List.of(Instant.parse("2026-12-07T09:00:00Z"), Instant.parse("2026-12-07T09:30:00Z")),
                PublicBookingService.scheduled(queue, monday, Instant.parse("2026-12-07T08:35:00Z")));
    }
}
