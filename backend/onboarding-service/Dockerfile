# syntax=docker/dockerfile:1
FROM maven:3.9-eclipse-temurin-26 AS build
WORKDIR /src
COPY tiko-context/pom.xml tiko-context/pom.xml
COPY tiko-context/src tiko-context/src
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -f tiko-context/pom.xml install -DskipTests
COPY onboarding-service/pom.xml onboarding-service/pom.xml
COPY onboarding-service/src onboarding-service/src
COPY queue-service/src/main/resources/db/migration queue-service/src/main/resources/db/migration
COPY appointment-service/src/main/resources/db/migration appointment-service/src/main/resources/db/migration
RUN --mount=type=cache,target=/root/.m2 mvn -B -q -f onboarding-service/pom.xml package -DskipTests && cp onboarding-service/target/*.jar /app.jar
FROM eclipse-temurin:25-jre-alpine
RUN addgroup -S -g 10001 app && adduser -S -u 10001 -G app app
COPY --from=build /app.jar /app.jar
# OpenTelemetry Java agent: traces without touching the code (Story CYBER-632).
# Off by default (no collector in docker compose). In the cluster set OTEL_SDK_DISABLED=false and
# OTEL_EXPORTER_OTLP_ENDPOINT=http://alloy.observability.svc:4318
ADD --chmod=444 --checksum=sha256:da44154cea128257779c8a782b9651fd7c0c6aa177cd3810f9a867ac8509555d \
    https://repo1.maven.org/maven2/io/opentelemetry/javaagent/opentelemetry-javaagent/2.34.0/opentelemetry-javaagent-2.34.0.jar \
    /opt/opentelemetry-javaagent.jar
ENV OTEL_SERVICE_NAME=onboarding-service \
    OTEL_SDK_DISABLED=true \
    OTEL_TRACES_EXPORTER=otlp \
    OTEL_EXPORTER_OTLP_PROTOCOL=http/protobuf \
    OTEL_METRICS_EXPORTER=none \
    OTEL_LOGS_EXPORTER=none
USER 10001
EXPOSE 9090
HEALTHCHECK --interval=10s --timeout=3s --start-period=120s --retries=10 CMD wget -qO- http://localhost:9090/actuator/health | grep -q UP || exit 1
ENTRYPOINT ["java", "-javaagent:/opt/opentelemetry-javaagent.jar", "-jar", "/app.jar"]
