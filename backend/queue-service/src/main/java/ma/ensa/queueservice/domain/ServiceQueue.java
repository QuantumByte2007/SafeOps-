package ma.ensa.queueservice.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;

/**
 * One line inside a site ("Accueil", "Résultats"). Ticket numbers come from {@link #lastNumber},
 * so taking a ticket must lock the row. The organization and site are those of the site anchor.
 */
@Entity
public class ServiceQueue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    private Establishment establishment;

    @Column(name = "organization_id", length = 64, nullable = false)
    private String organizationId;

    @Column(name = "site_id", length = 64, nullable = false)
    private String siteId;

    private String name;
    // letter in front of the ticket number: A-042
    private String prefix;
    private int avgServiceMinutes;
    // the counter that serves this queue, shown to the customer when called
    private String counter;
    private int lastNumber;

    @Column(name = "is_open", nullable = false)
    private boolean open = true;

    protected ServiceQueue() {
    }

    public ServiceQueue(Establishment site, String name, String prefix, int avgServiceMinutes, String counter) {
        this.establishment = site;
        this.organizationId = site.getOrganizationId();
        this.siteId = site.getSiteId();
        this.name = name;
        this.prefix = prefix;
        this.avgServiceMinutes = avgServiceMinutes;
        this.counter = counter;
    }

    public int nextNumber() {
        return ++lastNumber;
    }

    public boolean isOpen() {
        return open;
    }

    public void setOpen(boolean open) {
        this.open = open;
    }

    void update(String name, String prefix, int avgServiceMinutes, String counter) {
        this.name = name;
        this.prefix = prefix;
        this.avgServiceMinutes = avgServiceMinutes;
        this.counter = counter;
    }

    public Long getId() { return id; }
    public String getOrganizationId() { return organizationId; }
    public String getSiteId() { return siteId; }
    public String getName() { return name; }
    public String getPrefix() { return prefix; }
    public int getAvgServiceMinutes() { return avgServiceMinutes; }
    public String getCounter() { return counter; }
}
