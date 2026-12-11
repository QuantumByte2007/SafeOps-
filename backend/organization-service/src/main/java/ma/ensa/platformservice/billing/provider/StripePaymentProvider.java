package ma.ensa.platformservice.billing.provider;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;

import java.time.Clock;
import java.util.Locale;

/**
 * Stripe, TEST MODE ONLY. A live key is refused at startup. The keys come from the environment
 * (STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET); they are never written to a file, a log line or an
 * error message by this class.
 * <p>
 * One Checkout Session per payment (mode "payment", amount in centimes of MAD). The customer pays
 * on Stripe's page; the platform learns the result only from the signed
 * {@code checkout.session.completed} event.
 */
public class StripePaymentProvider implements PaymentProvider {

    public static final String CODE = "STRIPE";

    private final String secretKey;
    private final String webhookSecret;
    private final RestClient http;
    private final Clock clock;

    public StripePaymentProvider(String secretKey, String webhookSecret, RestClient.Builder http, String apiUrl, Clock clock) {
        if (secretKey == null || !(secretKey.startsWith("sk_test_") || secretKey.startsWith("rk_test_"))) {
            throw new IllegalStateException("Stripe: only TEST mode secret keys (sk_test_...) are accepted");
        }
        // optional: without it, payments are confirmed by asking Stripe (lookup) and webhooks are refused
        boolean noWebhook = webhookSecret == null || webhookSecret.isBlank();
        if (!noWebhook && !webhookSecret.startsWith("whsec_")) {
            throw new IllegalStateException("Stripe: STRIPE_WEBHOOK_SECRET must be a whsec_... secret");
        }
        this.secretKey = secretKey;
        this.webhookSecret = noWebhook ? null : webhookSecret;
        this.http = http.baseUrl(apiUrl).build();
        this.clock = clock;
    }

    @Override
    public String code() {
        return CODE;
    }

    @Override
    public Checkout startCheckout(CheckoutRequest request) {
        if (request.amountMinor() == null) {
            throw new PriceNotSetException();
        }
        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("mode", "payment");
        form.add("success_url", request.successUrl());
        form.add("cancel_url", request.cancelUrl());
        form.add("client_reference_id", request.organizationId().toString());
        form.add("metadata[payment_id]", request.paymentId().toString());
        form.add("metadata[organization_id]", request.organizationId().toString());
        form.add("line_items[0][quantity]", "1");
        form.add("line_items[0][price_data][currency]", request.currency().toLowerCase(Locale.ROOT));
        form.add("line_items[0][price_data][unit_amount]", request.amountMinor().toString());
        form.add("line_items[0][price_data][product_data][name]", request.description());
        try {
            JsonNode session = http.post().uri("/v1/checkout/sessions")
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + secretKey)
                    // the same payment never opens two sessions
                    .header("Idempotency-Key", "tiko-payment-" + request.paymentId())
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(form)
                    .retrieve()
                    .body(JsonNode.class);
            if (session == null || session.path("id").asString("").isBlank() || session.path("url").asString("").isBlank()) {
                throw new ProviderUnavailableException("Stripe answered without a checkout session");
            }
            return new Checkout(session.path("id").asString(), session.path("url").asString());
        } catch (RestClientResponseException e) {
            // the status only: the body may echo request details
            throw new ProviderUnavailableException("Stripe refused the checkout: HTTP " + e.getStatusCode().value());
        } catch (RestClientException e) {
            throw new ProviderUnavailableException("Stripe could not be reached");
        }
    }

    @Override
    public ProviderEvent verify(byte[] rawBody, String signatureHeader) {
        if (webhookSecret == null) {
            throw new InvalidSignatureException("no webhook secret configured");
        }
        return SignedEvents.verify(rawBody, signatureHeader, webhookSecret, clock);
    }

    /**
     * Reads the Checkout Session back from Stripe. Only a completed and paid session gives an
     * event (id "lookup:" + session id, dated at the session's creation, so a later webhook for the
     * same payment is never taken as newer than it).
     */
    @Override
    public java.util.Optional<ProviderEvent> lookup(String providerRef) {
        if (providerRef == null || !providerRef.matches("cs_[A-Za-z0-9_]+")) {
            return java.util.Optional.empty();
        }
        JsonNode session;
        try {
            session = http.get().uri("/v1/checkout/sessions/{id}", providerRef)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + secretKey)
                    .retrieve()
                    .body(JsonNode.class);
        } catch (RestClientResponseException e) {
            throw new ProviderUnavailableException("Stripe refused the lookup: HTTP " + e.getStatusCode().value());
        } catch (RestClientException e) {
            throw new ProviderUnavailableException("Stripe could not be reached");
        }
        if (session == null || !providerRef.equals(session.path("id").asString(""))
                || !"complete".equals(session.path("status").asString(""))
                || !"paid".equals(session.path("payment_status").asString(""))) {
            return java.util.Optional.empty();
        }
        java.util.UUID paymentId;
        try {
            paymentId = java.util.UUID.fromString(session.path("metadata").path("payment_id").asString(""));
        } catch (IllegalArgumentException e) {
            return java.util.Optional.empty();
        }
        return java.util.Optional.of(new ProviderEvent("lookup:" + providerRef, ProviderEvent.CHECKOUT_COMPLETED,
                java.time.Instant.ofEpochSecond(session.path("created").asLong(0)), providerRef, true, paymentId));
    }

    @Override
    public String toString() {
        return "StripePaymentProvider[test mode]";
    }

    /** Plan prices are not decided yet: nothing can be charged until they are. */
    public static class PriceNotSetException extends RuntimeException {
        public PriceNotSetException() {
            super("the plan price is not set");
        }
    }
}
