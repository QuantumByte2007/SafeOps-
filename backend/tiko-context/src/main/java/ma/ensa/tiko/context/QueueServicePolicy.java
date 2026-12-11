package ma.ensa.tiko.context;

import java.util.List;
import java.util.UUID;

public record QueueServicePolicy(String name, String prefix, Integer durationMinutes, boolean active,
                                 boolean appointmentEnabled, boolean walkInEnabled, String opensAt, String closesAt,
                                 String color, List<Station> stations, boolean configuredCounters, boolean customHours,
                                 BookingRules booking) {
    public record Station(UUID id, String name, boolean active, boolean maintenance) {}

    /**
     * The administrator's booking rules for the service: slot length (null: the duration), places
     * per slot (null: as many as the counters can take), and the booking window in days from today.
     */
    public record BookingRules(Integer slotMinutes, Integer placesPerSlot, int fromDays, int maxDays) {
        public static final BookingRules DEFAULT = new BookingRules(null, null, 0, 30);
    }

    public QueueServicePolicy(String name, String prefix, Integer durationMinutes, boolean active,
                              boolean appointmentEnabled, boolean walkInEnabled, String opensAt, String closesAt,
                              String color, List<Station> stations, boolean configuredCounters, boolean customHours) {
        this(name, prefix, durationMinutes, active, appointmentEnabled, walkInEnabled, opensAt, closesAt, color, stations,
                configuredCounters, customHours, BookingRules.DEFAULT);
    }

    public QueueServicePolicy(String name, String prefix, Integer durationMinutes, boolean active,
                              boolean appointmentEnabled, boolean walkInEnabled) {
        this(name, prefix, durationMinutes, active, appointmentEnabled, walkInEnabled, null, null, null, List.of(), false, false);
    }

    public QueueServicePolicy(String name, String prefix, Integer durationMinutes, boolean active,
                              boolean appointmentEnabled, boolean walkInEnabled, String opensAt, String closesAt,
                              String color, List<Station> stations, boolean configuredCounters) {
        this(name, prefix, durationMinutes, active, appointmentEnabled, walkInEnabled, opensAt, closesAt, color, stations, configuredCounters, false);
    }

    public QueueServicePolicy {
        stations = stations == null ? List.of() : List.copyOf(stations);
        booking = booking == null ? BookingRules.DEFAULT : booking;
    }
    public static QueueServicePolicy legacy() {
        return new QueueServicePolicy(null, null, null, true, true, true);
    }

    public String nameOr(String original) { return name == null ? original : name; }
}
