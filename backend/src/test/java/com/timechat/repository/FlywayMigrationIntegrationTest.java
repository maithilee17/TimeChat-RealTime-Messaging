package com.timechat.repository;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
class FlywayMigrationIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_flyway_test")
          .withUsername("timechat")
          .withPassword("timechat");

  @Test
  void freshDatabaseMigration_appliesAllMigrationsCleanly() throws Exception {
    String jdbcUrl = postgres.getJdbcUrl();
    String username = postgres.getUsername();
    String password = postgres.getPassword();

    // Create an isolated schema for fresh migration
    try (Connection conn = DriverManager.getConnection(jdbcUrl, username, password);
        Statement stmt = conn.createStatement()) {
      stmt.execute("CREATE SCHEMA IF NOT EXISTS fresh_schema");
    }

    Flyway flyway =
        Flyway.configure()
            .dataSource(jdbcUrl, username, password)
            .schemas("fresh_schema")
            .locations("classpath:db/migration")
            .load();

    var result = flyway.migrate();
    assertTrue(result.success, "Flyway migration should succeed");
    assertTrue(result.migrationsExecuted >= 5, "At least 5 migrations should be executed");
    assertEquals(
        "5", flyway.info().current().getVersion().getVersion(), "Current version should be V5");

    // Verify tables exist
    try (Connection conn = DriverManager.getConnection(jdbcUrl, username, password);
        Statement stmt = conn.createStatement()) {
      stmt.execute("SET search_path TO fresh_schema");
      try (ResultSet rs =
          stmt.executeQuery(
              "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'fresh_schema'")) {
        assertTrue(rs.next());
        assertTrue(rs.getInt(1) >= 7, "All application tables should be present in schema");
      }
    }
  }

  @Test
  void incrementalMigration_fromV4ToV5_preservesExistingData() throws Exception {
    String jdbcUrl = postgres.getJdbcUrl();
    String username = postgres.getUsername();
    String password = postgres.getPassword();

    // Create an isolated schema for upgrade testing
    try (Connection conn = DriverManager.getConnection(jdbcUrl, username, password);
        Statement stmt = conn.createStatement()) {
      stmt.execute("CREATE SCHEMA IF NOT EXISTS upgrade_schema");
    }

    // 1. Migrate up to V4 only
    Flyway flywayV4 =
        Flyway.configure()
            .dataSource(jdbcUrl, username, password)
            .schemas("upgrade_schema")
            .locations("classpath:db/migration")
            .target("4")
            .load();

    var resV4 = flywayV4.migrate();
    assertTrue(resV4.success);
    assertEquals("4", flywayV4.info().current().getVersion().getVersion());

    // 2. Insert historical data conforming to V4 schema
    UUID userId1 = UUID.randomUUID();
    UUID userId2 = UUID.randomUUID();
    UUID convId = UUID.randomUUID();
    UUID schedId = UUID.randomUUID();
    String schedContent = "Historical scheduled message from V4";

    try (Connection conn = DriverManager.getConnection(jdbcUrl, username, password);
        Statement stmt = conn.createStatement()) {
      stmt.execute("SET search_path TO upgrade_schema");

      // Insert users
      stmt.execute(
          String.format(
              "INSERT INTO users (id, email, password_hash, display_name, timezone, created_at, updated_at) "
                  + "VALUES ('%s', 'user1@example.com', 'hash', 'User 1', 'UTC', now(), now())",
              userId1));
      stmt.execute(
          String.format(
              "INSERT INTO users (id, email, password_hash, display_name, timezone, created_at, updated_at) "
                  + "VALUES ('%s', 'user2@example.com', 'hash', 'User 2', 'UTC', now(), now())",
              userId2));

      // Insert conversation
      stmt.execute(
          String.format(
              "INSERT INTO conversations (id, created_by, created_at, updated_at) VALUES ('%s', '%s', now(), now())",
              convId, userId1));

      // Insert members
      stmt.execute(
          String.format(
              "INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES ('%s', '%s', now())",
              convId, userId1));
      stmt.execute(
          String.format(
              "INSERT INTO conversation_members (conversation_id, user_id, joined_at) VALUES ('%s', '%s', now())",
              convId, userId2));

      // Insert V4 scheduled message
      stmt.execute(
          String.format(
              "INSERT INTO scheduled_messages (id, conversation_id, sender_id, content, scheduled_for, requested_timezone, status, attempts, created_at, updated_at) "
                  + "VALUES ('%s', '%s', '%s', '%s', now() + interval '1 hour', 'Asia/Kolkata', 'SCHEDULED', 0, now(), now())",
              schedId, convId, userId1, schedContent));
    }

    // 3. Migrate from V4 to V5
    Flyway flywayV5 =
        Flyway.configure()
            .dataSource(jdbcUrl, username, password)
            .schemas("upgrade_schema")
            .locations("classpath:db/migration")
            .load();

    var resV5 = flywayV5.migrate();
    assertTrue(resV5.success);
    assertEquals("5", flywayV5.info().current().getVersion().getVersion());

    // 4. Verify existing data preserved and new schema enhancements applied
    try (Connection conn = DriverManager.getConnection(jdbcUrl, username, password);
        Statement stmt = conn.createStatement()) {
      stmt.execute("SET search_path TO upgrade_schema");

      try (ResultSet rs =
          stmt.executeQuery(
              String.format(
                  "SELECT content, status, requested_timezone, next_attempt_at FROM scheduled_messages WHERE id = '%s'",
                  schedId))) {
        assertTrue(rs.next(), "Existing scheduled message must still exist");
        assertEquals(schedContent, rs.getString("content"));
        assertEquals("SCHEDULED", rs.getString("status"));
        // In V5 migration, requested_timezone defaults to UTC or is backfilled
        assertNotNull(rs.getString("requested_timezone"));
      }
    }
  }
}
