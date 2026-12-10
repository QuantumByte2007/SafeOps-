package ma.ensa.platformservice.config;

import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.time.Clock;
import java.time.ZoneId;

@Configuration
@EnableConfigurationProperties(PlatformProperties.class)
public class PlatformConfiguration {

    /** Tiko's single "today": the date in UTC+0. Tests replace this bean. */
    public static final ZoneId ZONE = ma.ensa.tiko.context.TikoTime.ZONE;

    @Bean
    Clock clock() {
        return Clock.system(ZONE);
    }
}
