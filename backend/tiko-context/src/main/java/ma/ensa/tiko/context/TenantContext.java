package ma.ensa.tiko.context;

import java.util.Arrays;
import java.util.List;

/**
 * Who is calling, as the api-gateway established it from the token and the platform database:
 * the user, the organization they act for (with its status), their role there, and the sites
 * they are explicitly assigned to. An ORG_ADMIN is assigned to every site of the organization.
 *
 * @param organizationId empty when the user belongs to no organization yet
 * @param readOnly       the membership was kept read-only after a downgrade
 */
public record TenantContext(String subject, String email, String organizationId, String organizationStatus,
                            String role, List<String> siteIds, boolean readOnly) {

    public static final String AGENT = "AGENT";
    public static final String MANAGER = "MANAGER";
    public static final String ORG_ADMIN = "ORG_ADMIN";
    /** The provider's own staff: they belong to no organization and never see organization data. */
    public static final String SUPER_ADMIN = "SUPER_ADMIN";
    public static final String SUPPORT = "SUPPORT";
    /** A backend service calling another one (the gateway asking the platform). */
    public static final String SERVICE = "SERVICE";

    public TenantContext {
        subject = clean(subject);
        email = clean(email);
        organizationId = clean(organizationId);
        organizationStatus = clean(organizationStatus);
        role = clean(role);
        siteIds = siteIds == null ? List.of() : siteIds.stream().map(TenantContext::clean).filter(s -> !s.isEmpty()).sorted().toList();
    }

    public static TenantContext service(String name) {
        return new TenantContext(name, "", "", "", SERVICE, List.of(), false);
    }

    public boolean isService() {
        return SERVICE.equals(role);
    }

    public boolean hasOrganization() {
        return !organizationId.isEmpty();
    }

    /** The organization may be used (status ACTIVE or PAST_DUE: a late payment keeps full access). */
    public boolean organizationUsable() {
        return "ACTIVE".equals(organizationStatus) || "PAST_DUE".equals(organizationStatus);
    }

    public TenantContext requireOrganization() {
        if (!hasOrganization()) {
            throw new TenantAccessException(403, "NO_ORGANIZATION");
        }
        return this;
    }

    /** Authorization by role. Isolation (which rows) is NOT done here: the database does it. */
    public TenantContext requireRole(String... allowed) {
        requireOrganization();
        if (Arrays.stream(allowed).noneMatch(role::equals)) {
            throw new TenantAccessException(403, "FORBIDDEN");
        }
        return this;
    }

    /** The provider's staff only (no organization): SUPER_ADMIN, SUPPORT. */
    public TenantContext requirePlatformRole(String... allowed) {
        if (hasOrganization() || Arrays.stream(allowed).noneMatch(role::equals)) {
            throw new TenantAccessException(403, "FORBIDDEN");
        }
        return this;
    }

    private static String clean(String value) {
        // a header value can never carry a line break (it would forge another header)
        return value == null ? "" : value.replaceAll("[\\r\\n]", "").trim();
    }
}
