package ma.ensa.platformservice.billing;

import com.jayway.jsonpath.JsonPath;
import ma.ensa.platformservice.PlatformIntegrationTest;
import ma.ensa.platformservice.PlatformTestConfiguration;
import ma.ensa.platformservice.PostgresSupport;
import ma.ensa.platformservice.SignupTest;
import ma.ensa.platformservice.billing.provider.PaymentProvider;
import ma.ensa.platformservice.billing.provider.PaymentProvider.ProviderEvent;
import ma.ensa.platformservice.billing.provider.SignedEvents;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.sql.Connection;
import java.sql.Statement;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doReturn;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * Back from the payment page, the platform asks the provider itself where the checkout stands
 * (Stripe without a reachable webhook, as on a local stack). The browser's word is never taken.
 */
class CheckoutConfirmTest extends PlatformIntegrationTest {

    static final Instant NOW = PlatformTestConfiguration.NOW;

    @MockitoSpyBean
    PaymentProvider provider;

    record Pending(UUID organizationId, String signupId, String token, UUID paymentId, String session) {
    }

    Pending pending(String email) throws Exception {
        String created = mvc.perform(post("/api/platform/signup").contentType(MediaType.APPLICATION_JSON).content(SignupTest.body(email)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID organizationId = UUID.fromString(JsonPath.read(created, "$.organizationId"));
        try (Connection c = PostgresSupport.superuser(); Statement s = c.createStatement()) {
            s.execute("UPDATE membership SET email_verified = true WHERE organization_id = '" + organizationId + "'");
        }
        String signupId = JsonPath.read(created, "$.signupId");
        String token = JsonPath.read(created, "$.signupToken");
        String redirect = JsonPath.read(mvc.perform(post("/api/platform/signup/" + signupId + "/checkout").header("X-Signup-Token", token))
                .andReturn().getResponse().getContentAsString(), "$.redirectUrl");
        String session = redirect.replaceAll(".*[?&]session=([^&]+).*", "$1");
        UUID payment = UUID.fromString(String.valueOf(SignupTest.single("SELECT id::text FROM payment WHERE provider_ref = ?", session)));
        return new Pending(organizationId, signupId, token, payment, session);
    }

    org.springframework.test.web.servlet.ResultActions confirm(Pending p, String token) throws Exception {
        return mvc.perform(post("/api/platform/signup/" + p.signupId() + "/checkout/confirm").header("X-Signup-Token", token));
    }

    @Test
    void aCheckoutTheProviderDoesNotReportPaidChangesNothing() throws Exception {
        Pending p = pending("confirm.unpaid@example.com");
        doReturn(Optional.empty()).when(provider).lookup(p.session());
        confirm(p, p.token()).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("PENDING_PAYMENT"));
        assertThat(WebhookTest.statusOf(p.organizationId())).isEqualTo("PENDING_PAYMENT");
        assertThat(SignupTest.single("SELECT status FROM payment WHERE id = ?", p.paymentId())).isEqualTo("PENDING");
    }

    @Test
    void aPaidCheckoutActivatesTheOrganizationOnceAndTheLaterWebhookIsNotStale() throws Exception {
        Pending p = pending("confirm.paid@example.com");
        Instant sessionCreated = NOW.minus(Duration.ofMinutes(3));
        doReturn(Optional.of(new ProviderEvent("lookup:" + p.session(), ProviderEvent.CHECKOUT_COMPLETED, sessionCreated, p.session(), true, p.paymentId())))
                .when(provider).lookup(p.session());

        confirm(p, p.token()).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
        assertThat(SignupTest.single("SELECT status FROM payment WHERE id = ?", p.paymentId())).isEqualTo("SUCCEEDED");
        // asked again (the page polls): nothing is applied twice
        confirm(p, p.token()).andExpect(status().isOk()).andExpect(jsonPath("$.status").value("ACTIVE"));
        assertThat(SignupTest.count("SELECT count(*) FROM audit_log WHERE organization_id = ? AND code = 'PAYMENT_RECEIVED'", p.organizationId())).isEqualTo(1);

        // the provider's own signed event, sent after the session was created, arrives later
        byte[] body = SignedEvents.checkoutCompleted("evt_after_" + UUID.randomUUID(), NOW, p.session(), p.paymentId(), true);
        mvc.perform(post("/api/platform/webhooks/fake").contentType(MediaType.APPLICATION_JSON).content(body)
                        .header(SignedEvents.HEADER, SignedEvents.sign(body, FAKE_SECRET, NOW)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.outcome").value("IGNORED_ALREADY_PAID"));
        assertThat(SignupTest.count("SELECT count(*) FROM audit_log WHERE organization_id = ? AND code = 'PAYMENT_TO_REVIEW'", p.organizationId())).isZero();
    }

    @Test
    void onlyTheSignupTokenMayAskForTheConfirmation() throws Exception {
        Pending p = pending("confirm.token@example.com");
        confirm(p, "not-the-token").andExpect(status().isNotFound());
        assertThat(WebhookTest.statusOf(p.organizationId())).isEqualTo("PENDING_PAYMENT");
    }
}
