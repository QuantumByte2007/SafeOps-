package ma.ensa.notification;

import ma.ensa.tiko.context.EmailNoticeMessage;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;

@SpringBootApplication
public class NotificationApplication {
    public static void main(String[] args) {
        SpringApplication.run(NotificationApplication.class, args);
    }

    @Bean
    Queue emailQueue() {
        return QueueBuilder.durable(EmailNoticeMessage.QUEUE)
                .deadLetterExchange("").deadLetterRoutingKey(EmailNoticeMessage.DEAD_LETTER_QUEUE)
                .build();
    }

    @Bean
    Queue failedEmailQueue() {
        return QueueBuilder.durable(EmailNoticeMessage.DEAD_LETTER_QUEUE).build();
    }
}
