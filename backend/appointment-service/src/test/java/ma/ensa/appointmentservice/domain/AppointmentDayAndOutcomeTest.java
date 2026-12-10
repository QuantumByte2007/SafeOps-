package ma.ensa.appointmentservice.domain;

import ma.ensa.appointmentservice.isolation.AppointmentTestDatabase;
import ma.ensa.tiko.context.ContextSigner;
import ma.ensa.tiko.context.TenantContext;
import ma.ensa.tiko.context.TenantContextFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalTime;
import java.util.List;
import java.util.UUID;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * Regression, API level:
 *   - one appointment a day per customer for the same service of an organization (staff booking,
 *     citizen booking and citizen rescheduling); another service, another day or another customer
 *     is not affected, and a cancelled appointment frees the day;
 *   - the agent alone ends the service: once the ticket made from an appointment is over in the
 *     queue, the appointment is COMPLETED (NO_SHOW, CANCELLED), with nothing asked of the customer.
 */
@SpringBootTest(properties = "appointment.ticket-outcomes.poll-ms=3600000")
class AppointmentDayAndOutcomeTest {

    static final String URL = AppointmentTestDatabase.create("appointments_day_outcome");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> URL);
        registry.add("spring.datasource.username", () -> AppointmentTestDatabase.APP_USER);
        registry.add("spring.datasource.password", () -> AppointmentTestDatabase.APP_PASSWORD);
        registry.add("tiko.context.key", () -> AppointmentTestDatabase.KEY);
    }

    static final List<String> MODULES = List.of("MANAGER_ROLE", "TICKET_TRANSFER", "BRANDING", "EXPORT", "REMINDERS", "FULL_STATS", "AUDIT");
    static final TenantContext ADMIN_A = new TenantContext("admin-a", "", "org-a", "ACTIVE", "ORG_ADMIN", List.of("site-a1"), false, MODULES);
    static final TenantContext CITIZEN = new TenantContext("citizen-1", "sam@example.test", "", "", TenantContext.CITIZEN, List.of(), false);

    @org.springframework.test.context.bean.override.mockito.MockitoBean
    BookingQueueClient queues;

    @Autowired
    WebApplicationContext context;

    @Autowired
    FilterRegistrationBean<TenantContextFilter> tenantContextFilter;

    @Autowired
    TicketOutcomeJob outcomes;

    MockMvc mvc;
    final ContextSigner signer = new ContextSigner(AppointmentTestDatabase.KEY, Clock.systemUTC(), Duration.ofSeconds(30));

    static BookingQueueClient.BookingQueue queue(long id) {
        return new BookingQueueClient.BookingQueue(id, "org-a", "site-a1", "Service " + id,
                IntStream.rangeClosed(1, 7).mapToObj(day -> new BookingQueueClient.Hours(day, LocalTime.of(0, 0), LocalTime.of(23, 30))).toList(),
                30, null, List.of());
    }

    @BeforeEach
    void setUp() throws Exception {
        mvc = MockMvcBuilders.webAppContextSetup(context).addFilters(tenantContextFilter.getFilter()).build();
        when(queues.getForStaff(anyLong(), anyString(), anyString())).thenAnswer(call -> queue(call.getArgument(0)));
        when(queues.get(anyString())).thenAnswer(call -> queue("Q2".equals(call.getArgument(0)) ? 2 : 1));
        try (Connection c = AppointmentTestDatabase.superuser(URL); Statement s = c.createStatement()) {
            s.execute("TRUNCATE appointment CASCADE");
        }
    }

    RequestPostProcessor signedAs(TenantContext caller) {
        return request -> {
            signer.sign(caller, request.getMethod(), request.getRequestURI()).forEach(request::addHeader);
            return request;
        };
    }

    MvcResult staffBook(long queueId, String startsAt, String email) throws Exception {
        return mvc.perform(post("/api/appointments").with(signedAs(ADMIN_A)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"siteId\":\"site-a1\",\"queueId\":" + queueId + ",\"startsAt\":\"" + startsAt
                        + "\",\"reason\":\"Visite\",\"customerName\":\"Nadia\",\"customerEmail\":\"" + email + "\"}")).andReturn();
    }

    MvcResult citizenBook(String code, String startsAt, String email) throws Exception {
        return mvc.perform(post("/api/citizen/appointments/queues/" + code).with(signedAs(CITIZEN)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"startsAt\":\"" + startsAt + "\",\"reason\":\"Visite\",\"name\":\"Sam\",\"email\":\"" + email + "\"}")).andReturn();
    }

    static String id(MvcResult result) throws Exception {
        return com.jayway.jsonpath.JsonPath.read(result.getResponse().getContentAsString(), "$.id");
    }

    static void assertRefusedSameDay(MvcResult result) throws Exception {
        assertThat(result.getResponse().getStatus()).isEqualTo(409);
        assertThat(result.getResponse().getContentAsString()).contains("ALREADY_BOOKED_THAT_DAY");
    }

    /** A time of the day in {@code days} days, Tiko time UTC+0 (citizens book up to 30 days ahead). */
    static String at(int days, String time) {
        var zone = ma.ensa.tiko.context.TikoTime.ZONE;
        return java.time.LocalDate.now(zone).plusDays(days).atTime(LocalTime.parse(time)).atZone(zone).toInstant().toString();
    }

    @Test
    void staffCannotBookTheSameCustomerTwiceTheSameDayForTheSameService() throws Exception {
        MvcResult first = staffBook(1, at(3, "09:00"), "sam@example.test");
        assertThat(first.getResponse().getStatus()).isEqualTo(201);
        // same service, same day, same customer (whatever the case of the address): refused
        assertRefusedSameDay(staffBook(1, at(3, "15:00"), "SAM@example.test"));
        // another service, another day, another customer: booked
        assertThat(staffBook(2, at(3, "15:00"), "sam@example.test").getResponse().getStatus()).isEqualTo(201);
        assertThat(staffBook(1, at(4, "09:00"), "sam@example.test").getResponse().getStatus()).isEqualTo(201);
        assertThat(staffBook(1, at(3, "15:00"), "nadia@example.test").getResponse().getStatus()).isEqualTo(201);
        // the first one cancelled frees the day
        assertThat(mvc.perform(post("/api/appointments/" + id(first) + "/cancel").with(signedAs(ADMIN_A))).andReturn().getResponse().getStatus()).isEqualTo(200);
        assertThat(staffBook(1, at(3, "16:00"), "sam@example.test").getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    void aCitizenGetsOneAppointmentADayPerServiceAndCannotMoveASecondOneOntoThatDay() throws Exception {
        // the page no longer asks a signed-in citizen for an e-mail: the account's is kept, whatever is sent
        MvcResult first = citizenBook("Q1", at(3, "22:30"), "forged@example.test");
        assertThat(first.getResponse().getStatus()).isEqualTo(201);
        try (Connection c = AppointmentTestDatabase.superuser(URL); Statement s = c.createStatement();
             java.sql.ResultSet rs = s.executeQuery("SELECT customer_email FROM appointment WHERE id = '" + id(first) + "'")) {
            assertThat(rs.next()).isTrue();
            assertThat(rs.getString(1)).isEqualTo("sam@example.test");
        }
        // without a name either: the booking is made in the account's e-mail
        assertThat(mvc.perform(post("/api/citizen/appointments/queues/Q2").with(signedAs(CITIZEN)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"startsAt\":\"" + at(6, "10:00") + "\"}")).andReturn().getResponse().getStatus()).isEqualTo(201);
        // the same account, even with another address: refused (the screenshot's two "Depot" the same evening)
        assertRefusedSameDay(citizenBook("Q1", at(3, "23:00"), "other@example.test"));
        assertThat(citizenBook("Q2", at(3, "23:00"), "sam@example.test").getResponse().getStatus()).isEqualTo(201);
        MvcResult nextDay = citizenBook("Q1", at(4, "10:00"), "sam@example.test");
        assertThat(nextDay.getResponse().getStatus()).isEqualTo(201);
        // moving the next day's appointment onto the day of the first one: refused; within its own day: fine
        assertRefusedSameDay(mvc.perform(post("/api/citizen/appointments/" + id(nextDay) + "/reschedule").with(signedAs(CITIZEN))
                .contentType(MediaType.APPLICATION_JSON).content("{\"startsAt\":\"" + at(3, "20:00") + "\"}")).andReturn());
        assertThat(mvc.perform(post("/api/citizen/appointments/" + id(nextDay) + "/reschedule").with(signedAs(CITIZEN))
                .contentType(MediaType.APPLICATION_JSON).content("{\"startsAt\":\"" + at(4, "11:00") + "\"}")).andReturn().getResponse().getStatus()).isEqualTo(200);
    }

    @Test
    void aCitizenBooksOnlyInsideTheServicesBookingWindow() throws Exception {
        // the administrator opens booking from tomorrow, up to 5 days ahead
        when(queues.get(anyString())).thenAnswer(call -> new BookingQueueClient.BookingQueue(1L, "org-a", "site-a1", "Depot",
                IntStream.rangeClosed(1, 7).mapToObj(day -> new BookingQueueClient.Hours(day, LocalTime.of(0, 0), LocalTime.of(23, 30))).toList(),
                30, null, List.of(), 30, 1, 1, 5));
        var zone = ma.ensa.tiko.context.TikoTime.ZONE;
        var today = java.time.LocalDate.now(zone);
        String todaySlots = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/public/appointments/queues/Q1/slots").param("day", today.toString())).andReturn().getResponse().getContentAsString();
        assertThat(com.jayway.jsonpath.JsonPath.<List<?>>read(todaySlots, "$.available")).isEmpty();
        assertThat(com.jayway.jsonpath.JsonPath.<String>read(todaySlots, "$.firstDay")).isEqualTo(today.plusDays(1).toString());
        assertThat(com.jayway.jsonpath.JsonPath.<String>read(todaySlots, "$.lastDay")).isEqualTo(today.plusDays(5).toString());
        String tomorrowSlots = mvc.perform(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .get("/api/public/appointments/queues/Q1/slots").param("day", today.plusDays(1).toString())).andReturn().getResponse().getContentAsString();
        assertThat(com.jayway.jsonpath.JsonPath.<List<?>>read(tomorrowSlots, "$.available")).isNotEmpty();

        MvcResult tooFar = citizenBook("Q1", at(6, "10:00"), "sam@example.test");
        assertThat(tooFar.getResponse().getStatus()).isEqualTo(409);
        assertThat(tooFar.getResponse().getContentAsString()).contains("OUTSIDE_BOOKING_WINDOW");
        assertThat(citizenBook("Q1", at(5, "10:00"), "sam@example.test").getResponse().getStatus()).isEqualTo(201);
    }

    @Test
    void theAppointmentIsCompletedOnceTheAgentServedItsTicket() throws Exception {
        UUID served = UUID.randomUUID(), missed = UUID.randomUUID(), waiting = UUID.randomUUID(), notCheckedIn = UUID.randomUUID();
        try (Connection c = AppointmentTestDatabase.superuser(URL); Statement s = c.createStatement()) {
            for (UUID id : List.of(served, missed, waiting, notCheckedIn)) {
                s.execute(("INSERT INTO appointment (id, establishment_id, organization_id, site_id, queue_id, starts_at, reason, status, created_at, ticket_id)"
                        + " VALUES ('%s', 'site-a1', 'org-a', 'site-a1', 1, now(), 'Depot', 'BOOKED', now(), %s)")
                        .formatted(id, id.equals(notCheckedIn) ? "NULL" : "'" + UUID.randomUUID() + "'"));
            }
        }
        when(queues.outcomes(any())).thenReturn(List.of(new BookingQueueClient.Outcome(served, "SERVED"),
                new BookingQueueClient.Outcome(missed, "NO_SHOW")));

        assertThat(outcomes.run()).isEqualTo(2);

        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<BookingQueueClient.CheckedIn>> asked = ArgumentCaptor.forClass(List.class);
        verify(queues).outcomes(asked.capture());
        // only the checked-in appointments are asked about, each with its own organization and site
        assertThat(asked.getValue()).extracting(BookingQueueClient.CheckedIn::appointmentId).containsExactlyInAnyOrder(served, missed, waiting);
        assertThat(asked.getValue()).allMatch(a -> "org-a".equals(a.organizationId()) && "site-a1".equals(a.siteId()) && a.ticketId() != null);
        assertThat(status(served)).isEqualTo("COMPLETED");
        assertThat(status(missed)).isEqualTo("NO_SHOW");
        assertThat(status(waiting)).isEqualTo("BOOKED");
        assertThat(status(notCheckedIn)).isEqualTo("BOOKED");
        // the next run leaves the closed ones alone
        assertThat(outcomes.run()).isZero();
    }

    static String status(UUID id) throws Exception {
        try (Connection c = AppointmentTestDatabase.superuser(URL);
             var q = c.prepareStatement("SELECT status FROM appointment WHERE id = ?")) {
            q.setObject(1, id);
            try (ResultSet rs = q.executeQuery()) {
                rs.next();
                return rs.getString(1);
            }
        }
    }
}
