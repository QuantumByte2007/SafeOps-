-- An UPDATE ... WHERE also checks the updated row against the SELECT policies: the job must be able
-- to read the appointment it has just closed, or PostgreSQL refuses the change. Still only
-- checked-in appointments (with a ticket); the job itself only picks the ones still booked.
ALTER POLICY ticket_outcome_read ON appointment
    USING (current_setting('tiko.role', true) = 'TICKET_OUTCOME_JOB' AND ticket_id IS NOT NULL);
