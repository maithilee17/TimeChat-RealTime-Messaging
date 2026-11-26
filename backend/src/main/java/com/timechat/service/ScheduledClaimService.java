package com.timechat.service;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ScheduledClaimService {
  public record ScheduledClaim(UUID id, Instant leaseExpiresAt) {}

  private final JdbcTemplate jdbc;
  private final int batch;
  private final long leaseSeconds;
  private final int maxAttempts;

  public ScheduledClaimService(
      JdbcTemplate jdbc,
      @Value("${timechat.scheduler.batch-size}") int batch,
      @Value("${timechat.scheduler.lease-seconds}") long leaseSeconds,
      @Value("${timechat.scheduler.max-attempts}") int maxAttempts) {
    this.jdbc = jdbc;
    this.batch = batch;
    this.leaseSeconds = leaseSeconds;
    this.maxAttempts = maxAttempts;
  }

  @Transactional
  public List<ScheduledClaim> claimWithLease() {
    var sql =
        """
            WITH due AS (
              SELECT id FROM scheduled_messages
              WHERE status='SCHEDULED' AND scheduled_for <= now() AND (next_attempt_at IS NULL OR next_attempt_at <= now())
              ORDER BY scheduled_for, id FOR UPDATE SKIP LOCKED LIMIT ?
            )
            UPDATE scheduled_messages s
            SET status='PROCESSING',
                processing_started_at=now(),
                lease_expires_at=now() + (? * interval '1 second'),
                attempts=attempts + 1,
                updated_at=now()
            FROM due WHERE s.id=due.id
            RETURNING s.id, s.lease_expires_at
            """;
    return jdbc.query(
        sql,
        (rs, row) ->
            new ScheduledClaim(rs.getObject(1, UUID.class), rs.getTimestamp(2).toInstant()),
        batch,
        leaseSeconds);
  }

  @Transactional
  public List<UUID> claim() {
    return claimWithLease().stream().map(ScheduledClaim::id).toList();
  }

  @Transactional
  public int recover() {
    // 1. Transition exhausted expired leases to FAILED
    int failed =
        jdbc.update(
            """
            UPDATE scheduled_messages
            SET status='FAILED',
                failed_at=now(),
                failure_reason='Processing lease expired after reaching maximum attempts',
                processing_started_at=NULL,
                lease_expires_at=NULL,
                updated_at=now()
            WHERE status='PROCESSING'
              AND lease_expires_at < now()
              AND attempts >= ?
            """,
            maxAttempts);

    // 2. Recover expired leases below max attempts back to SCHEDULED
    int recovered =
        jdbc.update(
            """
            UPDATE scheduled_messages
            SET status='SCHEDULED',
                processing_started_at=NULL,
                lease_expires_at=NULL,
                updated_at=now()
            WHERE status='PROCESSING'
              AND lease_expires_at < now()
              AND attempts < ?
            """,
            maxAttempts);

    return failed + recovered;
  }
}
