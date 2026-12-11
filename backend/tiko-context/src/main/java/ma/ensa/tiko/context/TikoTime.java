package ma.ensa.tiko.context;

import java.time.ZoneId;
import java.time.ZoneOffset;

/**
 * Tiko's one time zone: UTC+0, fixed. Morocco keeps UTC+0 all year (tz database 2026e), and a fixed
 * offset gives every service and every browser the same day and the same wall-clock time, whatever
 * version of the time zone data each one ships.
 */
public final class TikoTime {
    /** The zone of every "today", opening hour and slot. */
    public static final ZoneId ZONE = ZoneOffset.UTC;
    /** The same zone, for {@code @Scheduled(zone = ...)}. */
    public static final String CRON_ZONE = "UTC";

    private TikoTime() {}
}
