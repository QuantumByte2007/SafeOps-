-- Booking rules of a service, set by the organization's administrator:
--   slot_minutes       the length of a booking slot (NULL: the service's duration, as before)
--   places_per_slot    how many appointments one slot takes (NULL: as many as the counters serving
--                      the service can take, as before)
--   booking_from_days  the first day a customer may book, counted from today (0: the same day)
--   booking_max_days   the last day a customer may book, counted from today
-- Existing services keep their behaviour until the administrator sets the rules.
ALTER TABLE organization_service_definition
    ADD COLUMN slot_minutes integer CHECK (slot_minutes BETWEEN 5 AND 240),
    ADD COLUMN places_per_slot integer CHECK (places_per_slot BETWEEN 1 AND 100),
    ADD COLUMN booking_from_days integer NOT NULL DEFAULT 0 CHECK (booking_from_days BETWEEN 0 AND 365),
    ADD COLUMN booking_max_days integer NOT NULL DEFAULT 30 CHECK (booking_max_days BETWEEN 0 AND 365),
    ADD CONSTRAINT service_booking_window CHECK (booking_from_days <= booking_max_days);
