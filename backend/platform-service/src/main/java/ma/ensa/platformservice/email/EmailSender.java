package ma.ensa.platformservice.email;

import java.util.UUID;

/**
 * Sends an e-mail. Called inside the business transaction: an implementation must only record
 * the message (outbox) and let delivery happen after commit, so a rolled-back signup sends nothing.
 * Today only {@link OutboxEmailSender} exists (simulated: stored, never delivered).
 */
public interface EmailSender {

    void send(UUID organizationId, String recipient, String subject, String body);
}
