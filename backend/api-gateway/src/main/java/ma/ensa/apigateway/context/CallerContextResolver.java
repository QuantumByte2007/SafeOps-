package ma.ensa.apigateway.context;

import ma.ensa.apigateway.auth.AuthenticatedUser;
import ma.ensa.tiko.context.TenantContext;

/**
 * Turns a verified user into the caller context the services receive: which organization they
 * act for (and its status), their role there and their sites. The truth is the platform
 * database, read on every request (a suspension applies at once, whatever the token says).
 */
public interface CallerContextResolver {

    /**
     * @param requestedOrganization the organization the user picked (X-Tiko-Organization), or null
     * @throws PlatformUnavailableException when the platform cannot answer
     */
    TenantContext resolve(AuthenticatedUser user, String requestedOrganization);

    class PlatformUnavailableException extends RuntimeException {
        public PlatformUnavailableException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
