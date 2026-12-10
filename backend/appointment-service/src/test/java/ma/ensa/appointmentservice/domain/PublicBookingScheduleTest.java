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
                        new BookingQueueClient.Hours(2, LocalTime.of(9, 0), LocalTime.of(11, 0))), null);
        assertEquals(List.of(Instant.parse("2026-12-07T09:00:00Z"), Instant.parse("2026-12-07T09:30:00Z")),
                PublicBookingService.scheduled(queue, monday, Instant.parse("2026-12-07T08:35:00Z")));
    }
    @Test
    void configuredDurationFitsWithinOpeningHoursAndReservesOverlaps() {
        var monday = LocalDate.parse("2026-12-07");
        var queue = new BookingQueueClient.BookingQueue(1L, "org", "site", "Accueil",
                List.of(new BookingQueueClient.Hours(1, LocalTime.of(9, 10), LocalTime.of(10, 0))), 20);
        Instant start = Instant.parse("2026-12-07T08:10:00Z");
        assertEquals(List.of(start, start.plusSeconds(1200)),
                PublicBookingService.scheduled(queue, monday, start.minusSeconds(1)));
        var booked = new SlotCapacity.Window(start, start.plusSeconds(1200));
        org.junit.jupiter.api.Assertions.assertTrue(booked.overlaps(start.plusSeconds(900), 20));
        org.junit.jupiter.api.Assertions.assertFalse(booked.overlaps(start.plusSeconds(1200), 20));
    }

    static BookingQueueClient.BookingQueue ruled(Integer slot, Integer places, int from, int max) {
        return new BookingQueueClient.BookingQueue(1L, "org", "site", "Depot",
                List.of(new BookingQueueClient.Hours(1, LocalTime.of(9, 0), LocalTime.of(11, 0))), 30, null, List.of(),
                slot, places, from, max);
    }

    @Test
    void theAdministratorsSlotLengthSetsTheStepBetweenSlots() {
        var monday = LocalDate.parse("2026-12-07");
        // 9:00-11:00 (Tiko time, UTC+0): 20 minute slots, whatever the 30 minute duration
        var slots = PublicBookingService.scheduled(ruled(20, 1, 0, 30), monday, Instant.parse("2026-12-07T07:00:00Z"));
        assertEquals(6, slots.size());
        assertEquals(Instant.parse("2026-12-07T09:20:00Z"), slots.get(1));
    }

    @Test
    void theAdministratorsPlacesPerSlotLimitTheBookingsOfASlot() {
        var queue = ruled(30, 2, 0, 30);
        var capacity = new SlotCapacity(null, null, null);
        Instant slot = Instant.parse("2026-12-07T08:00:00Z");
        var one = new SharedBookingCapacity.Booking(1L, new SlotCapacity.Window(slot, slot.plusSeconds(1800)));
        var otherService = new SharedBookingCapacity.Booking(2L, new SlotCapacity.Window(slot, slot.plusSeconds(1800)));
        var nextSlot = new SharedBookingCapacity.Booking(1L, new SlotCapacity.Window(slot.plusSeconds(1800), slot.plusSeconds(3600)));
        org.junit.jupiter.api.Assertions.assertTrue(capacity.canFit(queue, List.of(one, otherService, nextSlot), slot));
        org.junit.jupiter.api.Assertions.assertFalse(capacity.canFit(queue, List.of(one, one), slot));
        org.junit.jupiter.api.Assertions.assertTrue(capacity.canFit(ruled(30, 3, 0, 30), List.of(one, one), slot));
    }

    @Test
    void theBookingWindowCountsDaysFromTodayInTikoTime() {
        Instant now = Instant.parse("2026-12-09T23:30:00Z"); // 23:30 on the 9th (UTC+0)
        var fromTomorrow = ruled(30, 1, 1, 7);
        org.junit.jupiter.api.Assertions.assertFalse(PublicBookingService.bookable(fromTomorrow, LocalDate.parse("2026-12-09"), now));
        org.junit.jupiter.api.Assertions.assertTrue(PublicBookingService.bookable(fromTomorrow, LocalDate.parse("2026-12-10"), now));
        org.junit.jupiter.api.Assertions.assertTrue(PublicBookingService.bookable(fromTomorrow, LocalDate.parse("2026-12-16"), now));
        org.junit.jupiter.api.Assertions.assertFalse(PublicBookingService.bookable(fromTomorrow, LocalDate.parse("2026-12-17"), now));
        var sameDayOnly = ruled(30, 1, 0, 0);
        org.junit.jupiter.api.Assertions.assertTrue(PublicBookingService.bookable(sameDayOnly, LocalDate.parse("2026-12-09"), now));
        org.junit.jupiter.api.Assertions.assertFalse(PublicBookingService.bookable(sameDayOnly, LocalDate.parse("2026-12-10"), now));
    }
}
