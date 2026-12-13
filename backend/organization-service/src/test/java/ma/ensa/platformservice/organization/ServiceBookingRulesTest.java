package ma.ensa.platformservice.organization;

import com.jayway.jsonpath.JsonPath;
import ma.ensa.platformservice.PlatformIntegrationTest;
import ma.ensa.platformservice.PostgresSupport;
import ma.ensa.platformservice.SignupTest;
import ma.ensa.tiko.context.ContextSigner;
import ma.ensa.tiko.context.TenantContext;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * API, regression: the administrator sets each service's booking rules (slot length, people per
 * slot, first and last day open to booking). They are saved, kept when an edit leaves them out,
 * refused when the window is inverted, and given to queue-service with the service's queue policy.
 */
class ServiceBookingRulesTest extends PlatformIntegrationTest {

    @MockitoBean
    OrganizationQueueDirectory queues;

    final ContextSigner signer = new ContextSigner(KEY, Clock.systemUTC(), Duration.ofSeconds(30));

    RequestPostProcessor as(TenantContext caller) {
        return r -> {
            signer.sign(caller, r.getMethod(), r.getRequestURI()).forEach(r::addHeader);
            return r;
        };
    }

    static String service(String rules) {
        return """
                {"code":"DEPOT","name":"Dépôt","description":"","prefix":"D","durationMinutes":15,
                 "appointmentEnabled":true,"walkInEnabled":true,"active":true,"queueCode":null%s}""".formatted(rules);
    }

    @Test
    void theAdministratorSetsTheBookingRulesOfAService() throws Exception {
        String email = UUID.randomUUID() + "@rules.test";
        String signup = mvc.perform(post("/api/platform/signup").contentType(MediaType.APPLICATION_JSON)
                        .content(SignupTest.body(email).replace("Clinique Test", "Regles " + UUID.randomUUID().toString().substring(0, 6))))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        UUID org = UUID.fromString(JsonPath.read(signup, "$.organizationId"));
        try (Connection c = PostgresSupport.superuser(); Statement s = c.createStatement()) {
            s.execute("UPDATE organization SET status = 'ACTIVE' WHERE id = '" + org + "'");
        }
        TenantContext admin = new TenantContext(identity.subjectsByEmail.get(email), email, org.toString(), "ACTIVE", "ORG_ADMIN", List.of(), false);

        // a new service without rules: the defaults (same day up to 30 days, slots of its duration)
        String plain = mvc.perform(post("/api/platform/workspace/services").with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(service("")))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.slotMinutes").isEmpty())
                .andExpect(jsonPath("$.bookingFromDays").value(0))
                .andExpect(jsonPath("$.bookingMaxDays").value(30)).andReturn().getResponse().getContentAsString();
        UUID id = UUID.fromString(JsonPath.read(plain, "$.id"));

        // slots of 20 minutes, 3 people each, from tomorrow up to 14 days
        mvc.perform(put("/api/platform/workspace/services/" + id).with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(service(",\"slotMinutes\":20,\"placesPerSlot\":3,\"bookingFromDays\":1,\"bookingMaxDays\":14")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slotMinutes").value(20)).andExpect(jsonPath("$.placesPerSlot").value(3))
                .andExpect(jsonPath("$.bookingFromDays").value(1)).andExpect(jsonPath("$.bookingMaxDays").value(14));
        // an edit that leaves the rules out keeps them
        mvc.perform(put("/api/platform/workspace/services/" + id).with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(service("")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.placesPerSlot").value(3)).andExpect(jsonPath("$.bookingMaxDays").value(14));
        // a window that ends before it starts, or out of bounds: refused
        mvc.perform(put("/api/platform/workspace/services/" + id).with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(service(",\"bookingFromDays\":5,\"bookingMaxDays\":2")))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_BOOKING_WINDOW"));
        mvc.perform(put("/api/platform/workspace/services/" + id).with(as(admin)).contentType(MediaType.APPLICATION_JSON)
                        .content(service(",\"placesPerSlot\":0")))
                .andExpect(status().isBadRequest());

        // queue-service receives them with the queue's policy
        when(queues.provision(eq(org), any(), any())).thenReturn(new OrganizationQueueDirectory.ProvisionedQueue(88L, "rules-depot"));
        mvc.perform(post("/api/platform/workspace/services/" + id + "/queue").with(as(admin))).andExpect(status().isOk());
        mvc.perform(get("/internal/organizations/" + org + "/queue-policies/88").with(as(TenantContext.service("queue-service"))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.booking.slotMinutes").value(20)).andExpect(jsonPath("$.booking.placesPerSlot").value(3))
                .andExpect(jsonPath("$.booking.fromDays").value(1)).andExpect(jsonPath("$.booking.maxDays").value(14));
    }
}
