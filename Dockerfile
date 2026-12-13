FROM eclipse-temurin:25-jre-jammy


RUN groupadd --system --gid 10001 app \
 && useradd --system --uid 10001 --gid app --no-create-home --shell /usr/sbin/nologin app

WORKDIR /app
ARG service
COPY --chown=app:app backend/${service}/target/*.jar app.jar

USER 10001:10001
ENTRYPOINT ["java", "-jar", "app.jar"]