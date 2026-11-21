package ma.ensa.tiko.context;

/**
 * The REAL standing of an organization (and of one of its sites), asked from platform-service at
 * the moment it matters (a ticket or an appointment is created), whatever the caller's token
 * or context says.
 *
 * @param status          organization status (ACTIVE, PAST_DUE, SUSPENDED, ...); empty when unknown
 * @param siteKnown       the site belongs to the organization
 * @param siteReadOnly    the site was kept read-only after a downgrade
 */
public record OrganizationStanding(String status, boolean siteKnown, boolean siteReadOnly) {

    public static final OrganizationStanding UNKNOWN = new OrganizationStanding("", false, false);

    /** ACTIVE or PAST_DUE (a late payment keeps full access), on a site that is not read-only. */
    public boolean acceptsNewWork() {
        return ("ACTIVE".equals(status) || "PAST_DUE".equals(status)) && siteKnown && !siteReadOnly;
    }

    /** Where to ask. Implemented over HTTP by {@link HttpOrganizationStandingSource}. */
    public interface Source {
        /** @throws StandingUnavailableException when the platform cannot answer (callers then refuse: fail closed) */
        OrganizationStanding standing(String organizationId, String siteId);
    }

    public static class StandingUnavailableException extends RuntimeException {
        public StandingUnavailableException(String message) {
            super(message);
        }
    }
}
