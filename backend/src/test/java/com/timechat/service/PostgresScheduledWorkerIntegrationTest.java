package com.timechat.service;

import static org.junit.jupiter.api.Assertions.*;

import com.timechat.domain.*;
import com.timechat.repository.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(
    properties = {
      "timechat.workers.enabled=false",
      "timechat.scheduler.max-attempts=5",
      "timechat.scheduler.lease-seconds=60"
    })
class PostgresScheduledWorkerIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_test")
          .withUsername("timechat")
          .withPassword("timechat");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
    registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    registry.add("spring.flyway.enabled", () -> "true");
  }

  @Autowired UserRepository users;
  @Autowired ConversationRepository conversations;
  @Autowired ScheduledMessageRepository schedules;
  @Autowired MessageRepository messages;
  @Autowired ScheduledClaimService claims;
  @Autowired ScheduledDeliveryProcessor processor;
  @Autowired ScheduledFailureService failures;

  @Test
  void dueJobIsClaimedOnceAndCreatesOneMessage() {
    var alice = user("worker-a@example.test");
    var bob = user("worker-b@example.test");
    var conversation = createConversation(alice, bob);

    var job = createScheduled(conversation, alice, "durable hello", Instant.now().minusSeconds(1));
    var first = claims.claim();
    assertEquals(1, first.size());
    assertTrue(claims.claim().isEmpty());

    processor.deliver(first.getFirst());

    var delivered = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SENT, delivered.getStatus());
    assertNotNull(delivered.getDeliveredAt());
    assertNull(delivered.getLeaseExpiresAt());

    assertEquals(
        job.getId(),
        messages
            .findBySourceScheduledMessageId(job.getId())
            .orElseThrow()
            .getSourceScheduledMessageId());

    // Repeated delivery is idempotent
    processor.deliver(job.getId());
    assertEquals(
        1,
        messages.findAll().stream()
            .filter(m -> job.getId().equals(m.getSourceScheduledMessageId()))
            .count());
  }

  @Test
  void futureJobIsNotClaimed() {
    var alice = user("future-a@example.test");
    var bob = user("future-b@example.test");
    var conversation = createConversation(alice, bob);

    createScheduled(conversation, alice, "not yet", Instant.now().plusSeconds(120));
    assertTrue(claims.claim().isEmpty());
  }

  @Test
  void recoveryOfExpiredLeaseBelowMaxAttempts() {
    var alice = user("rec-sub-a@example.test");
    var bob = user("rec-sub-b@example.test");
    var conversation = createConversation(alice, bob);

    var job = createScheduled(conversation, alice, "recoverable", Instant.now().minusSeconds(60));
    job.setStatus(ScheduledStatus.PROCESSING);
    job.setAttempts(2);
    job.setProcessingStartedAt(Instant.now().minusSeconds(70));
    job.setLeaseExpiresAt(Instant.now().minusSeconds(10)); // Expired!
    schedules.saveAndFlush(job);

    int recovered = claims.recover();
    assertTrue(recovered >= 1);

    var after = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SCHEDULED, after.getStatus());
    assertNull(after.getProcessingStartedAt());
    assertNull(after.getLeaseExpiresAt());
    assertEquals(2, after.getAttempts(), "Attempts should be preserved");
  }

  @Test
  void recoveryOfExpiredLeaseAtMaxAttemptsTransitionsToFailed() {
    var alice = user("rec-max-a@example.test");
    var bob = user("rec-max-b@example.test");
    var conversation = createConversation(alice, bob);

    var job =
        createScheduled(conversation, alice, "exhausted lease", Instant.now().minusSeconds(60));
    job.setStatus(ScheduledStatus.PROCESSING);
    job.setAttempts(5); // At configured max attempts (5)
    job.setProcessingStartedAt(Instant.now().minusSeconds(70));
    job.setLeaseExpiresAt(Instant.now().minusSeconds(10)); // Expired!
    schedules.saveAndFlush(job);

    int recovered = claims.recover();
    assertTrue(recovered >= 1);

    var after = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.FAILED, after.getStatus());
    assertNotNull(after.getFailedAt());
    assertNotNull(after.getFailureReason());
    assertTrue(after.getFailureReason().contains("maximum attempts"));
    assertNull(after.getProcessingStartedAt());
    assertNull(after.getLeaseExpiresAt());
  }

  @Test
  void repeatedWorkerFailuresTransitionToFailed() {
    var alice = user("fail-a@example.test");
    var bob = user("fail-b@example.test");
    var conversation = createConversation(alice, bob);

    var job = createScheduled(conversation, alice, "failing job", Instant.now().minusSeconds(1));
    job.setStatus(ScheduledStatus.PROCESSING);
    job.setAttempts(4);
    schedules.saveAndFlush(job);

    // Failure at attempt 4: retries scheduled
    failures.failed(job.getId(), new RuntimeException("Transient network issue"));
    var after4 = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SCHEDULED, after4.getStatus());
    assertNotNull(after4.getNextAttemptAt());

    // Next claim (attempt 5)
    after4.setStatus(ScheduledStatus.PROCESSING);
    after4.setAttempts(5);
    schedules.saveAndFlush(after4);

    // Failure at attempt 5 (exhaustion)
    failures.failed(job.getId(), new RuntimeException("Final failure"));
    var after5 = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.FAILED, after5.getStatus());
    assertNotNull(after5.getFailedAt());
    assertNull(after5.getLeaseExpiresAt());
    assertTrue(after5.getFailureReason().contains("Final failure"));
  }

  @Test
  void successfulProcessingAfterRecovery() {
    var alice = user("succ-rec-a@example.test");
    var bob = user("succ-rec-b@example.test");
    var conversation = createConversation(alice, bob);

    var job =
        createScheduled(
            conversation, alice, "crash recovery hello", Instant.now().minusSeconds(100));
    job.setStatus(ScheduledStatus.PROCESSING);
    job.setAttempts(1);
    job.setLeaseExpiresAt(Instant.now().minusSeconds(10));
    schedules.saveAndFlush(job);

    // Lease expired -> recover to SCHEDULED
    claims.recover();
    var recovered = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SCHEDULED, recovered.getStatus());

    // Worker claims it again
    var claimed = claims.claimWithLease();
    var matchingClaim =
        claimed.stream().filter(c -> c.id().equals(job.getId())).findFirst().orElseThrow();
    assertEquals(2, schedules.findById(job.getId()).orElseThrow().getAttempts());

    // Worker delivers successfully
    processor.deliver(matchingClaim.id(), matchingClaim.leaseExpiresAt());

    var finished = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SENT, finished.getStatus());
    assertNotNull(finished.getDeliveredAt());
    assertNull(finished.getLeaseExpiresAt());
    assertEquals(
        1,
        messages.findAll().stream()
            .filter(m -> job.getId().equals(m.getSourceScheduledMessageId()))
            .count());
  }

  @Test
  void simultaneousClaimsAreMutuallyExclusive() throws Exception {
    var alice = user("simul-a@example.test");
    var bob = user("simul-b@example.test");
    var conversation = createConversation(alice, bob);

    List<UUID> jobIds = new ArrayList<>();
    for (int i = 0; i < 6; i++) {
      var job =
          createScheduled(conversation, alice, "concurrent " + i, Instant.now().minusSeconds(10));
      jobIds.add(job.getId());
    }

    int threads = 3;
    ExecutorService executor = Executors.newFixedThreadPool(threads);
    List<Future<List<UUID>>> futures = new ArrayList<>();

    for (int t = 0; t < threads; t++) {
      futures.add(executor.submit(() -> claims.claim()));
    }

    Set<UUID> allClaimed = new HashSet<>();
    int totalClaimed = 0;
    for (var f : futures) {
      List<UUID> claimed = f.get();
      totalClaimed += claimed.size();
      for (UUID id : claimed) {
        assertTrue(allClaimed.add(id), "Each job must be claimed by at most one worker");
      }
    }
    executor.shutdown();
    assertEquals(allClaimed.size(), totalClaimed, "No job should be claimed twice concurrently");
  }

  @Test
  void staleWorkerCompletionAfterAnotherWorkerReclaimsJobIsNoop() {
    var alice = user("stale-a@example.test");
    var bob = user("stale-b@example.test");
    var conversation = createConversation(alice, bob);

    var job = createScheduled(conversation, alice, "stale test", Instant.now().minusSeconds(10));

    // Worker 1 claims
    var claim1 =
        claims.claimWithLease().stream()
            .filter(c -> c.id().equals(job.getId()))
            .findFirst()
            .orElseThrow();
    Instant worker1Lease = claim1.leaseExpiresAt();

    // Simulate Worker 1 stalling: lease expires
    var inDb = schedules.findById(job.getId()).orElseThrow();
    inDb.setLeaseExpiresAt(Instant.now().minusSeconds(1));
    schedules.saveAndFlush(inDb);

    // Recovery runs and Worker 2 claims
    claims.recover();
    var claim2 =
        claims.claimWithLease().stream()
            .filter(c -> c.id().equals(job.getId()))
            .findFirst()
            .orElseThrow();
    Instant worker2Lease = claim2.leaseExpiresAt();
    assertNotEquals(worker1Lease, worker2Lease);

    // Worker 1 wakes up with stale lease and tries to deliver
    processor.deliver(job.getId(), worker1Lease);

    // Status must still be PROCESSING owned by Worker 2!
    var during = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.PROCESSING, during.getStatus());
    assertEquals(worker2Lease, during.getLeaseExpiresAt());

    // Worker 2 delivers
    processor.deliver(job.getId(), worker2Lease);

    var afterWorker2 = schedules.findById(job.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SENT, afterWorker2.getStatus());
  }

  @Test
  void preventionOfDuplicatePersistedMessages() {
    var alice = user("dup-a@example.test");
    var bob = user("dup-b@example.test");
    var conversation = createConversation(alice, bob);

    var job =
        createScheduled(conversation, alice, "idempotent test", Instant.now().minusSeconds(5));
    var claim =
        claims.claimWithLease().stream()
            .filter(c -> c.id().equals(job.getId()))
            .findFirst()
            .orElseThrow();

    // Deliver multiple times
    processor.deliver(claim.id(), claim.leaseExpiresAt());
    processor.deliver(claim.id(), claim.leaseExpiresAt());
    processor.deliver(claim.id());

    long count =
        messages.findAll().stream()
            .filter(m -> job.getId().equals(m.getSourceScheduledMessageId()))
            .count();
    assertEquals(1, count, "Exactly one message must exist in database");
  }

  @Test
  void preservationOfTerminalStates() {
    var alice = user("term-a@example.test");
    var bob = user("term-b@example.test");
    var conversation = createConversation(alice, bob);

    var sentJob = createScheduled(conversation, alice, "sent", Instant.now().minusSeconds(10));
    sentJob.setStatus(ScheduledStatus.SENT);
    sentJob.setDeliveredAt(Instant.now());
    schedules.saveAndFlush(sentJob);

    var failedJob = createScheduled(conversation, alice, "failed", Instant.now().minusSeconds(10));
    failedJob.setStatus(ScheduledStatus.FAILED);
    failedJob.setFailedAt(Instant.now());
    failedJob.setFailureReason("Permanently failed");
    schedules.saveAndFlush(failedJob);

    var cancelledJob =
        createScheduled(conversation, alice, "cancelled", Instant.now().minusSeconds(10));
    cancelledJob.setStatus(ScheduledStatus.CANCELLED);
    cancelledJob.setCancelledAt(Instant.now());
    schedules.saveAndFlush(cancelledJob);

    // Recovery and claims must ignore all terminal rows
    claims.recover();
    var claimed = claims.claim();
    assertFalse(claimed.contains(sentJob.getId()));
    assertFalse(claimed.contains(failedJob.getId()));
    assertFalse(claimed.contains(cancelledJob.getId()));

    assertEquals(
        ScheduledStatus.SENT, schedules.findById(sentJob.getId()).orElseThrow().getStatus());
    assertEquals(
        ScheduledStatus.FAILED, schedules.findById(failedJob.getId()).orElseThrow().getStatus());
    assertEquals(
        ScheduledStatus.CANCELLED,
        schedules.findById(cancelledJob.getId()).orElseThrow().getStatus());
  }

  private User user(String email) {
    var user = new User();
    user.setEmail(email);
    user.setDisplayName(email.substring(0, email.indexOf('@')));
    user.setPasswordHash("not-used-in-worker-test");
    user.setTimezone("UTC");
    return users.save(user);
  }

  private Conversation createConversation(User creator, User participant) {
    var conversation = new Conversation();
    conversation.setCreatedBy(creator);
    conversation.getMembers().add(creator);
    conversation.getMembers().add(participant);
    return conversations.save(conversation);
  }

  private ScheduledMessage createScheduled(
      Conversation conversation, User sender, String content, Instant scheduledFor) {
    var job = new ScheduledMessage();
    job.setConversation(conversation);
    job.setSender(sender);
    job.setContent(content);
    job.setScheduledFor(scheduledFor);
    job.setNextAttemptAt(scheduledFor);
    job.setRequestedTimezone("UTC");
    job.setStatus(ScheduledStatus.SCHEDULED);
    return schedules.saveAndFlush(job);
  }
}
