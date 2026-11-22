package ma.ensa.platformservice.internal;

import ma.ensa.tiko.context.Module;

import ma.ensa.tiko.context.TenantContext;
import ma.ensa.tiko.context.TenantDatabase;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * Backend-to-backend only (/internal/**: SERVICE callers signed with the shared key, never routed
 * by the gateway). The api-gateway asks, for every authenticated request: for this user, which
 * organization, with which status, role and sites? The answer is read from the database each time.
 */
@RestController
@RequestMapping("/internal")
public class InternalContextController {

    private final JdbcClient jdbc;
    private final TenantDatabase tenants;

    public InternalContextController(JdbcClient jdbc, TenantDatabase tenants) {
        this.jdbc = jdbc;
        this.tenants = tenants;
    }

    /** modules: the optional modules of the organization's plan; the services check them (Module, requireModule). */
    public record CallerContext(String organizationId, String organizationStatus, String role, List<String> siteIds,
                                boolean readOnly, List<String> modules) {
        static final CallerContext NONE = new CallerContext("", "", "", List.of(), false, List.of());
    }

    record Membership(UUID id, UUID organizationId, String role, boolean readOnly, String status, List<String> modules) {
    }

    @Module(Module.NONE)
    @GetMapping("/context")
    public CallerContext context(@RequestParam String subject, @RequestParam(required = false) String organization) {
        TenantContext asUser = new TenantContext(subject, "", "", "", "", List.of(), false);
        // 0. the provider's own staff (SUPER_ADMIN, SUPPORT): no organization, so no organization data anywhere
        String platformRole = tenants.as(asUser, "", () -> jdbc.sql("SELECT role FROM platform_staff WHERE subject = ?")
                .param(subject).query(String.class).optional().orElse(null));
        if (platformRole != null) {
            return new CallerContext("", "", platformRole, List.of(), false, List.of());
        }

        // 1. as the user: their own active memberships, in any organization (policy "own memberships")
        List<Membership> memberships = tenants.as(asUser, "", () -> jdbc.sql("""
                        SELECT m.id, m.organization_id, m.role, m.read_only, o.status, p.modules
                        FROM membership m
                        JOIN organization o ON o.id = m.organization_id
                        JOIN plan p ON p.code = o.plan_code
                        WHERE m.user_subject = ? AND m.active
                        ORDER BY m.created_at""")
                .param(subject)
                .query((rs, i) -> new Membership((UUID) rs.getObject("id"), (UUID) rs.getObject("organization_id"),
                        rs.getString("role"), rs.getBoolean("read_only"), rs.getString("status"),
                        Arrays.asList((String[]) rs.getArray("modules").getArray())))
                .list());

        // 2. the organization the user picked, else their first one. Picking one they do not belong to gives nothing.
        Membership chosen = organization == null || organization.isBlank()
                ? memberships.stream().findFirst().orElse(null)
                : memberships.stream().filter(m -> m.organizationId().toString().equals(organization)).findFirst().orElse(null);
        if (chosen == null) {
            return CallerContext.NONE;
        }

        // 3. inside that organization only: the sites explicitly assigned to the membership
        TenantContext inside = new TenantContext("platform", "", chosen.organizationId().toString(), "", TenantContext.ORG_ADMIN, List.of(), false);
        List<String> sites = tenants.as(inside, "", () -> jdbc.sql(
                        "SELECT site_id::text FROM membership_site WHERE membership_id = ? ORDER BY site_id")
                .param(chosen.id()).query(String.class).list());

        // 4. the plan only reduces rights: without the MANAGER_ROLE module a manager acts as an agent
        String role = TenantContext.MANAGER.equals(chosen.role()) && !chosen.modules().contains("MANAGER_ROLE")
                ? TenantContext.AGENT : chosen.role();
        return new CallerContext(chosen.organizationId().toString(), chosen.status(), role, sites, chosen.readOnly(), chosen.modules());
    }
}
