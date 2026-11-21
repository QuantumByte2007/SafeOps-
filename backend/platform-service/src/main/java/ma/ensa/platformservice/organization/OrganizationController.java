package ma.ensa.platformservice.organization;

import jakarta.validation.Valid;
import ma.ensa.platformservice.organization.OrganizationDtos.ActiveInput;
import ma.ensa.platformservice.organization.OrganizationDtos.Invitation;
import ma.ensa.platformservice.organization.OrganizationDtos.Me;
import ma.ensa.platformservice.organization.OrganizationDtos.SiteInput;
import ma.ensa.platformservice.organization.OrganizationDtos.SiteView;
import ma.ensa.platformservice.organization.OrganizationDtos.StaffInput;
import ma.ensa.platformservice.organization.OrganizationDtos.StaffMember;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/** The organization space, through the api-gateway (signed caller context). */
@RestController
@RequestMapping("/api/platform")
public class OrganizationController {

    private final OrganizationService organizations;

    public OrganizationController(OrganizationService organizations) {
        this.organizations = organizations;
    }

    @GetMapping("/me")
    public Me me() {
        return organizations.me();
    }

    @GetMapping("/sites")
    public List<SiteView> sites() {
        return organizations.sites();
    }

    @PostMapping("/sites")
    @ResponseStatus(HttpStatus.CREATED)
    public SiteView createSite(@Valid @RequestBody SiteInput input) {
        return organizations.createSite(input);
    }

    @PutMapping("/sites/{id}")
    public SiteView updateSite(@PathVariable UUID id, @Valid @RequestBody SiteInput input) {
        return organizations.updateSite(id, input);
    }

    @GetMapping("/staff")
    public List<StaffMember> staff() {
        return organizations.staff();
    }

    @PostMapping("/staff")
    @ResponseStatus(HttpStatus.CREATED)
    public Invitation invite(@Valid @RequestBody StaffInput input) {
        return organizations.invite(input);
    }

    @PutMapping("/staff/{id}/active")
    public List<StaffMember> setActive(@PathVariable UUID id, @Valid @RequestBody ActiveInput input) {
        return organizations.setActive(id, input.active());
    }
}
