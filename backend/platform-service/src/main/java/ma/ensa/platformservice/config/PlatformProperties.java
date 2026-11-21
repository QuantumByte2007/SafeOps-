package ma.ensa.platformservice.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** platform.* settings. */
@ConfigurationProperties(prefix = "platform")
public record PlatformProperties(Keycloak keycloak, String publicUrl, Email email) {

    public record Keycloak(String baseUrl, String realm, String clientId, String clientSecret) {
    }

    /** simulated = messages only land in the email_outbox table. */
    public record Email(boolean simulated) {
    }
}
