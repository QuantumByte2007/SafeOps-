package ma.ensa.platformservice.billing;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * A payment confirmed by a signed provider event: the payment and its invoices are paid, the due
 * date moves past the paid months, then the organization's status follows (see apply()).
 * Runs inside the webhook's transaction, in the PLATFORM context.
 */
@Service
public class PaymentApplication {

    private final JdbcClient jdbc;
    private final Platform platform;
    private final BillingCalendar calendar;
    private final Invoices invoices;
    private final Clock clock;

    public PaymentApplication(JdbcClient jdbc, Platform platform, BillingCalendar calendar, Invoices invoices, Clock clock) {
        this.jdbc = jdbc;
        this.platform = platform;
        this.calendar = calendar;
        this.invoices = invoices;
        this.clock = clock;
    }

    public void apply(UUID organizationId, UUID paymentId, String actor) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        jdbc.sql("UPDATE payment SET status = 'SUCCEEDED', succeeded_at = ? WHERE id = ?").params(now, paymentId).update();
        record Paid(String number, String kind, LocalDate periodStart) {
        }
        List<Paid> paid = jdbc.sql("""
                        UPDATE invoice SET status = 'PAID', paid_at = ?
                        WHERE status = 'OPEN' AND id IN (SELECT invoice_id FROM payment_invoice WHERE payment_id = ?)
                        RETURNING number, kind, period_start""")
                .params(now, paymentId)
                .query((rs, i) -> new Paid(rs.getString(1), rs.getString(2), rs.getObject(3, LocalDate.class))).list();

        // the next due date: the 1st after the last month paid
        LocalDate due = jdbc.sql("SELECT due_date FROM organization WHERE id = ?").param(organizationId).query(LocalDate.class).optional().orElse(null);
        for (Paid invoice : paid) {
            if (!"UPGRADE".equals(invoice.kind())) {
                LocalDate next = BillingCalendar.firstOfNextMonth(invoice.periodStart());
                if (due == null || next.isAfter(due)) {
                    due = next;
                }
            }
        }
        jdbc.sql("UPDATE organization SET due_date = ? WHERE id = ?").params(due, organizationId).update();
        platform.audit(organizationId, actor, "PAYMENT_RECEIVED", String.join(", ", paid.stream().map(Paid::number).toList()));

        statusAfterPayment(organizationId, actor);
    }

    /** Back to ACTIVE when nothing due remains, except a MANUAL suspension, which only a SUPER_ADMIN lifts. */
    private void statusAfterPayment(UUID organizationId, String actor) {
        record Status(String status, String reason) {
        }
        Status current = jdbc.sql("SELECT status, suspension_reason FROM organization WHERE id = ?").param(organizationId)
                .query((rs, i) -> new Status(rs.getString(1), rs.getString(2))).single();
        if ("SUSPENDED".equals(current.status()) && "MANUAL".equals(current.reason())) {
            platform.audit(organizationId, actor, "TRANSITION_REFUSED", "PAYMENT_RECEIVED SUSPENDED/MANUAL -> ACTIVE");
            return;
        }
        boolean waiting = List.of("PENDING_PAYMENT", "PAST_DUE", "SUSPENDED").contains(current.status());
        if (waiting && !invoices.overdue(organizationId, calendar.today())) {
            jdbc.sql("UPDATE organization SET status = 'ACTIVE', suspension_reason = NULL WHERE id = ?").param(organizationId).update();
            jdbc.sql("""
                            INSERT INTO status_history (id, organization_id, at, event, from_status, from_reason, to_status, to_reason, actor)
                            VALUES (?, ?, ?, 'PAYMENT_RECEIVED', ?, ?, 'ACTIVE', NULL, ?)""")
                    .params(UUID.randomUUID(), organizationId, OffsetDateTime.now(clock), current.status(), current.reason(), actor).update();
            platform.audit(organizationId, actor, "STATUS_CHANGED", current.status() + " -> ACTIVE (PAYMENT_RECEIVED)");
        }
    }
}
