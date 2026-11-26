# Stage 1: Build application from source
FROM maven:3.9.11-eclipse-temurin-21 AS builder
WORKDIR /workspace

# Copy build descriptor and source code
COPY pom.xml .
COPY src ./src

# Package executable Spring Boot archive
# Note: Unit, integration, and E2E tests are executed in dedicated verification stages and are skipped here for fast, reproducible container packaging.
RUN mvn clean package -DskipTests -B

# Stage 2: Minimal, secure Java 21 runtime
FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S timechat && adduser -S timechat -G timechat
WORKDIR /app

COPY --from=builder --chown=timechat:timechat /workspace/target/timechat-backend-*.jar app.jar

USER timechat:timechat
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=30s --retries=5 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/actuator/health || exit 1

ENTRYPOINT ["java", "-Djava.security.egd=file:/dev/./urandom", "-jar", "app.jar"]
