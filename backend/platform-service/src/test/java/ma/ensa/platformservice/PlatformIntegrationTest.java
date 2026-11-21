package ma.ensa.platformservice;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.context.WebApplicationContext;

/** Base for tests that drive the whole service (MockMvc) on the shared test Postgres. */
@SpringBootTest
@Import(PlatformTestConfiguration.class)
public abstract class PlatformIntegrationTest {

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", PostgresSupport::jdbcUrl);
        registry.add("spring.datasource.username", () -> PostgresSupport.APP_USER);
        registry.add("spring.datasource.password", () -> PostgresSupport.APP_PASSWORD);
        registry.add("platform.public-url", () -> "http://app.test");
    }

    @Autowired
    protected WebApplicationContext context;

    @Autowired
    protected TestIdentityProvider identity;

    protected MockMvc mvc;

    @BeforeEach
    void mockMvc() {
        mvc = MockMvcBuilders.webAppContextSetup(context).build();
        PlatformTestConfiguration.EMAIL_FAILS.set(false);
    }
}
