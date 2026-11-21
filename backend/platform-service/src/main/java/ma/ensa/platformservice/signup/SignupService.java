package ma.ensa.platformservice.signup;

import ma.ensa.platformservice.config.PlatformProperties;
import ma.ensa.platformservice.email.EmailSender;
import ma.ensa.platformservice.identity.IdentityProvider;
import ma.ensa.platformservice.signup.SignupDtos.Checkout;
import ma.ensa.platformservice.signup.SignupDtos.OutboxMessage;
import ma.ensa.platformservice.signup.SignupDtos.SignupCreated;
import ma.ensa.platformservice.signup.SignupDtos.SignupRequest;
import ma.ensa.platformservice.signup.SignupDtos.SignupStatus;
import ma.ensa.platformservice.web.ApiException;
import ma.ensa.tiko.context.TenantContext;
import ma.ensa.tiko.context.TenantDatabase;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Signup: a new organization (PENDING_PAYMENT) and its first ORG_ADMIN, then e-mail verification.
 * The account is created in the identity provider first; if the database work then fails, the
 * account is deleted again, so a failed signup leaves nothing behind.
 */
@Service
public class SignupService {

    static final Duration VERIFICATION_LIFETIME = Duration.ofHours(48);
    static final Duration SESSION_LIFETIME = Duration.ofDays(7);

    private final JdbcClient jdbc;
    private final TransactionTemplate tx;
    private final IdentityProvider identity;
    private final EmailSender email;
    private final PlatformProperties properties;
    private final Clock clock;
    private final TenantDatabase tenants;

    public SignupService(JdbcClient jdbc, TransactionTemplate tx, IdentityProvider identity, EmailSender email,
                         PlatformProperties properties, Clock clock, TenantDatabase tenants) {
        this.jdbc = jdbc;
        this.tx = tx;
        this.identity = identity;
        this.email = email;
        this.properties = properties;
        this.clock = clock;
        this.tenants = tenants;
    }

    /** The platform acting inside one organization (row-level security lets it see that organization only). */
    static TenantContext inside(UUID organizationId) {
        return new TenantContext("platform", "", organizationId.toString(), "", TenantContext.ORG_ADMIN, List.of(), false);
    }

    /** The platform itself: the only context in which status, plan and due date may change. */
    public static final TenantContext PLATFORM = new TenantContext("platform", "", "", "", "PLATFORM", List.of(), false);

    /** No organization yet: only the row matching the secret being redeemed is visible. */
    static final TenantContext REDEEMING = new TenantContext("platform", "", "", "", "", List.of(), false);

    public SignupCreated signup(SignupRequest request) {
        String address = request.email().trim().toLowerCase(Locale.ROOT);
        String name = request.adminName().trim();
        String subject = identity.createUser(address, name, request.password());
        try {
            UUID organizationId = UUID.randomUUID();
            // every row of the new organization is written as that organization (WITH CHECK)
            return tx.execute(status -> tenants.as(inside(organizationId), "",
                    () -> createOrganization(organizationId, request, address, name, subject)));
        } catch (RuntimeException e) {
            identity.deleteUserQuietly(subject);
            throw e;
        }
    }

    private SignupCreated createOrganization(UUID organizationId, SignupRequest request, String address, String name, String subject) {
        OffsetDateTime now = OffsetDateTime.now(clock);
        UUID membershipId = UUID.randomUUID();
        UUID signupId = UUID.randomUUID();
        String verificationToken = Tokens.newToken();
        String signupToken = Tokens.newToken();

        jdbc.sql("INSERT INTO organization (id, name, type, plan_code, status, created_at) VALUES (?, ?, ?, ?, 'PENDING_PAYMENT', ?)")
                .params(organizationId, request.organizationName().trim(), request.type(), request.plan(), now).update();
        jdbc.sql("INSERT INTO membership (id, organization_id, user_subject, email, display_name, role, created_at) VALUES (?, ?, ?, ?, ?, 'ORG_ADMIN', ?)")
                .params(membershipId, organizationId, subject, address, name, now).update();
        jdbc.sql("INSERT INTO email_verification (token_hash, membership_id, organization_id, expires_at) VALUES (?, ?, ?, ?)")
                .params(Tokens.hash(verificationToken), membershipId, organizationId, now.plus(VERIFICATION_LIFETIME)).update();
        jdbc.sql("INSERT INTO signup_session (id, organization_id, token_hash, expires_at) VALUES (?, ?, ?, ?)")
                .params(signupId, organizationId, Tokens.hash(signupToken), now.plus(SESSION_LIFETIME)).update();
        audit(organizationId, "Plateforme", "ORG_CREATED", "Inscription en ligne, en attente de paiement");

        String link = properties.publicUrl() + "/signup/verify?token=" + verificationToken;
        email.send(organizationId, address, "Confirmez votre adresse e-mail",
                "Bonjour " + name + ",\n\nConfirmez votre adresse pour continuer l'inscription de "
                        + request.organizationName().trim() + " :\n" + link + "\n\nCe lien expire dans 48 heures.");
        return new SignupCreated(signupId, signupToken, organizationId, "PENDING_PAYMENT");
    }

    /** Uses a verification token once; marks the membership and the account verified. */
    public void verify(String token) {
        tx.executeWithoutResult(status -> {
            OffsetDateTime now = OffsetDateTime.now(clock);
            String hash = Tokens.hash(token);
            // 1. redeem the secret: only the verification row with this hash is visible
            Map<String, Object> row = tenants.as(REDEEMING, hash, () -> jdbc.sql("""
                            SELECT membership_id, organization_id FROM email_verification
                            WHERE token_hash = ? AND used_at IS NULL AND expires_at > ? FOR UPDATE""")
                    .params(hash, now)
                    .query().listOfRows().stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "INVALID_TOKEN")));
            UUID organizationId = (UUID) row.get("organization_id");
            // 2. act inside that organization only
            tenants.as(inside(organizationId), "", () -> {
                jdbc.sql("UPDATE email_verification SET used_at = ? WHERE token_hash = ?").params(now, hash).update();
                String subject = jdbc.sql("UPDATE membership SET email_verified = true WHERE id = ? RETURNING user_subject")
                        .param(row.get("membership_id")).query(String.class).single();
                audit(organizationId, "Plateforme", "EMAIL_VERIFIED", "");
                identity.markEmailVerified(subject);
                return null;
            });
        });
    }

    public SignupStatus status(UUID signupId, String signupToken) {
        UUID organizationId = organizationOf(signupId, signupToken);
        Map<String, Object> row = tenants.as(inside(organizationId), "", () -> jdbc.sql("""
                        SELECT o.name, o.type, o.plan_code, o.status, p.monthly_price_minor, m.email, m.email_verified
                        FROM organization o JOIN plan p ON p.code = o.plan_code
                        JOIN membership m ON m.organization_id = o.id AND m.role = 'ORG_ADMIN'
                        WHERE o.id = ? ORDER BY m.created_at LIMIT 1""")
                .param(organizationId).query().listOfRows().stream().findFirst().orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND")));
        return new SignupStatus(organizationId, (String) row.get("name"), (String) row.get("type"), (String) row.get("plan_code"),
                (String) row.get("status"), (String) row.get("email"), (Boolean) row.get("email_verified"),
                checkout((String) row.get("plan_code"), (Integer) row.get("monthly_price_minor")));
    }

    /** First month pro rata from today (Africa/Casablanca) to the end of the month, then every 1st. */
    Checkout checkout(String plan, Integer monthlyPriceMinor) {
        LocalDate today = LocalDate.now(clock);
        int daysInMonth = today.lengthOfMonth();
        return new Checkout(plan, monthlyPriceMinor, today, today.with(TemporalAdjusters.lastDayOfMonth()),
                daysInMonth - today.getDayOfMonth() + 1, daysInMonth, today.with(TemporalAdjusters.firstDayOfNextMonth()));
    }

    /**
     * SIMULATED payment only (404 otherwise): stands in for the payment provider's confirmation.
     * The e-mail must be verified first. PENDING_PAYMENT becomes ACTIVE; the next due date is the
     * 1st of next month (Africa/Casablanca), the first month being paid pro rata.
     */
    public SignupStatus simulatedPayment(UUID signupId, String signupToken) {
        if (!"auto".equals(properties.payments().provider()) && !"fake".equals(properties.payments().provider())) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND");
        }
        UUID organizationId = organizationOf(signupId, signupToken);
        // the status is changed in the PLATFORM context only (the database refuses it otherwise)
        tx.executeWithoutResult(s -> tenants.as(PLATFORM, "", () -> {
            boolean verified = jdbc.sql("SELECT bool_or(email_verified) FROM membership WHERE role = 'ORG_ADMIN' AND organization_id = ?").param(organizationId)
                    .query(Boolean.class).optional().orElse(false);
            if (!verified) {
                throw new ApiException(HttpStatus.CONFLICT, "EMAIL_NOT_VERIFIED");
            }
            int changed = jdbc.sql("UPDATE organization SET status = 'ACTIVE', due_date = ? WHERE id = ? AND status = 'PENDING_PAYMENT'")
                    .params(LocalDate.now(clock).with(TemporalAdjusters.firstDayOfNextMonth()), organizationId).update();
            if (changed == 0) {
                throw new ApiException(HttpStatus.CONFLICT, "NOT_PENDING_PAYMENT");
            }
            audit(organizationId, "Plateforme", "PAYMENT_RECEIVED", "Paiement simulé (aucun prestataire connecté)");
            audit(organizationId, "Plateforme", "ORG_ACTIVATED", "");
            return null;
        }));
        return status(signupId, signupToken);
    }

    /** SIMULATED e-mail only: the unfinished signup may read the messages it was sent. */
    public List<OutboxMessage> outbox(UUID signupId, String signupToken) {
        if (!properties.email().simulated()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND");
        }
        UUID organizationId = organizationOf(signupId, signupToken);
        return tenants.as(inside(organizationId), "", () -> jdbc.sql("SELECT recipient, subject, body FROM email_outbox WHERE organization_id = ? ORDER BY created_at")
                .param(organizationId).query(OutboxMessage.class).list());
    }

    /** The signup session the browser holds; same answer for "unknown" and "wrong token". */
    UUID organizationOf(UUID signupId, String signupToken) {
        if (signupToken == null || signupToken.isBlank()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND");
        }
        // only the session row with this id is visible, and the token must match
        return tenants.as(REDEEMING, signupId.toString(), () -> jdbc.sql(
                        "SELECT organization_id FROM signup_session WHERE id = ? AND token_hash = ? AND expires_at > ?")
                .params(signupId, Tokens.hash(signupToken), OffsetDateTime.now(clock))
                .query(UUID.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND")));
    }

    private void audit(UUID organizationId, String actor, String code, String detail) {
        jdbc.sql("INSERT INTO audit_log (id, organization_id, at, actor, code, detail) VALUES (?, ?, ?, ?, ?, ?)")
                .params(UUID.randomUUID(), organizationId, OffsetDateTime.now(clock), actor, code, detail).update();
    }
}
