-- The ticket outcome job closes an appointment once the ticket made from it is over (the agent
-- served it, the customer missed the call, or the ticket was cancelled). It works across
-- organizations (no caller), and only on checked-in appointments still booked: it reads those and
-- moves them to their outcome, nothing else.
CREATE POLICY ticket_outcome_read ON appointment FOR SELECT
    USING (current_setting('tiko.role', true) = 'TICKET_OUTCOME_JOB' AND status = 'BOOKED' AND ticket_id IS NOT NULL);
CREATE POLICY ticket_outcome_write ON appointment FOR UPDATE
    USING (current_setting('tiko.role', true) = 'TICKET_OUTCOME_JOB' AND status = 'BOOKED' AND ticket_id IS NOT NULL)
    WITH CHECK (current_setting('tiko.role', true) = 'TICKET_OUTCOME_JOB' AND ticket_id IS NOT NULL
        AND status IN ('COMPLETED', 'NO_SHOW', 'CANCELLED'));
