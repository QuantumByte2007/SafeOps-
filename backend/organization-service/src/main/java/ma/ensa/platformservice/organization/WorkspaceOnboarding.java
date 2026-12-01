package ma.ensa.platformservice.organization;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import ma.ensa.platformservice.web.ApiException;
import ma.ensa.tiko.context.TenantContext;
import ma.ensa.tiko.context.TenantContextHolder;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WorkspaceOnboarding {
    public record Progress(int step, String error) {}
    public record Update(@NotNull @Min(1) @Max(3) Integer step, @Pattern(regexp = "SETUP_FAILED") String error) {}

    private final JdbcClient jdbc;

    public WorkspaceOnboarding(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public Progress progress() {
        return load(administrator(), false);
    }

    @Transactional
    public Progress update(Update input) {
        String organization = administrator();
        Progress current = load(organization, true);
        if (input.step() <= current.step()) return current;
        if (input.step() != current.step() + 1) throw new ApiException(HttpStatus.CONFLICT, "INVALID_TRANSITION");
        jdbc.sql("UPDATE organization SET workspace_setup_step = ?, workspace_setup_error = ? WHERE id = ?::uuid")
                .params(input.error() == null ? input.step() : current.step(), input.error(), organization).update();
        return load(organization, false);
    }

    private Progress load(String organization, boolean lock) {
        String query = "SELECT workspace_setup_step, workspace_setup_error FROM organization WHERE id = ?::uuid";
        return jdbc.sql(lock ? query + " FOR UPDATE" : query).param(organization)
                .query((rs, row) -> new Progress(rs.getInt(1), rs.getString(2))).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "NOT_FOUND"));
    }

    private static String administrator() {
        var caller = TenantContextHolder.require().requireRole(TenantContext.ORG_ADMIN);
        if (!TenantContext.ORG_ADMIN.equals(caller.role())) throw new ApiException(HttpStatus.FORBIDDEN, "FORBIDDEN");
        return caller.organizationId();
    }
}
