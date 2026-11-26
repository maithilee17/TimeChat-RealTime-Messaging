package com.timechat.service;

import static org.junit.jupiter.api.Assertions.*;

import com.timechat.domain.*;
import com.timechat.repository.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(properties = {"timechat.workers.enabled=false"})
class PostgresConcurrencyIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_concurrency_test")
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

  @Autowired ScheduledClaimService claimService;
  @Autowired ScheduledMessageRepository scheduledRepo;
  @Autowired ScheduledMessageService scheduledService;
  @Autowired ConversationService conversationService;
  @Autowired UserRepository userRepo;
  @Autowired ConversationRepository conversationRepo;
  @Autowired PasswordEncoder passwordEncoder;
  @Autowired JdbcTemplate jdbc;

  private User createUser(String name) {
    User u = new User();
    u.setEmail(name.toLowerCase().replace(" ", "") + "." + UUID.randomUUID() + "@example.test");
    u.setPasswordHash(passwordEncoder.encode("Password123!"));
    u.setDisplayName(name);
    u.setTimezone("UTC");
    return userRepo.save(u);
  }

  private Conversation createConv(User a, User b) {
    return conversationService.create(a.getId(), b.getId());
  }

  @Test
  void concurrentWorkerClaims_neverClaimSameMessageTwice() throws Exception {
    User alice = createUser("WorkerClaim Alice");
    User bob = createUser("WorkerClaim Bob");
    Conversation conv = createConv(alice, bob);

    int messageCount = 20;
    Instant past = Instant.now().minusSeconds(60);

    for (int i = 0; i < messageCount; i++) {
      ScheduledMessage sm = new ScheduledMessage();
      sm.setSender(alice);
      sm.setConversation(conv);
      sm.setContent("Due message " + i);
      sm.setScheduledFor(past);
      sm.setNextAttemptAt(past);
      sm.setRequestedTimezone("UTC");
      sm.setStatus(ScheduledStatus.SCHEDULED);
      scheduledRepo.save(sm);
    }

    int threadCount = 8;
    ExecutorService executor = Executors.newFixedThreadPool(threadCount);
    CountDownLatch startLatch = new CountDownLatch(1);
    CountDownLatch doneLatch = new CountDownLatch(threadCount);

    Set<UUID> allClaimedIds = Collections.synchronizedSet(new HashSet<>());
    AtomicInteger totalClaimsCount = new AtomicInteger(0);

    for (int i = 0; i < threadCount; i++) {
      executor.submit(
          () -> {
            try {
              startLatch.await();
              // Each thread attempts to claim until empty
              for (int attempt = 0; attempt < 10; attempt++) {
                var claims = claimService.claimWithLease();
                if (claims.isEmpty()) break;
                for (var claim : claims) {
                  allClaimedIds.add(claim.id());
                  totalClaimsCount.incrementAndGet();
                }
              }
            } catch (Exception e) {
              e.printStackTrace();
            } finally {
              doneLatch.countDown();
            }
          });
    }

    startLatch.countDown();
    assertTrue(doneLatch.await(15, TimeUnit.SECONDS));
    executor.shutdown();

    // Verify no message was claimed more than once
    assertEquals(
        allClaimedIds.size(),
        totalClaimsCount.get(),
        "Each message must be claimed exactly once (no duplicates)");
    assertTrue(allClaimedIds.size() >= messageCount, "All ready messages must be claimed");
  }

  @Test
  void concurrentManualRetries_onlyOneThreadSucceeds() throws Exception {
    User alice = createUser("Retry Alice");
    User bob = createUser("Retry Bob");
    Conversation conv = createConv(alice, bob);

    ScheduledMessage sm = new ScheduledMessage();
    sm.setSender(alice);
    sm.setConversation(conv);
    sm.setContent("Failed message to retry");
    sm.setScheduledFor(Instant.now().minusSeconds(100));
    sm.setRequestedTimezone("UTC");
    sm.setStatus(ScheduledStatus.FAILED);
    sm.setFailureReason("Simulated network timeout");
    sm.setFailedAt(Instant.now());
    sm.setAttempts(3);
    scheduledRepo.save(sm);

    int threadCount = 6;
    ExecutorService executor = Executors.newFixedThreadPool(threadCount);
    CountDownLatch startLatch = new CountDownLatch(1);
    CountDownLatch doneLatch = new CountDownLatch(threadCount);

    AtomicInteger successCount = new AtomicInteger(0);
    AtomicInteger conflictCount = new AtomicInteger(0);
    Instant newTime = Instant.now().plusSeconds(3600);

    for (int i = 0; i < threadCount; i++) {
      executor.submit(
          () -> {
            try {
              startLatch.await();
              scheduledService.retry(alice.getId(), sm.getId(), newTime, "UTC");
              successCount.incrementAndGet();
            } catch (ResponseStatusException rse) {
              if (rse.getStatusCode().value() == 409) {
                conflictCount.incrementAndGet();
              }
            } catch (Exception ignored) {
            } finally {
              doneLatch.countDown();
            }
          });
    }

    startLatch.countDown();
    assertTrue(doneLatch.await(10, TimeUnit.SECONDS));
    executor.shutdown();

    // Exactly one retry succeeds; other concurrent threads receive 409 Conflict
    assertEquals(1, successCount.get(), "Exactly one concurrent retry should succeed");
    assertEquals(
        threadCount - 1,
        conflictCount.get(),
        "Other concurrent retries should receive 409 Conflict");

    var updated = scheduledRepo.findById(sm.getId()).orElseThrow();
    assertEquals(ScheduledStatus.SCHEDULED, updated.getStatus());
    assertEquals(0, updated.getAttempts());
  }

  @Test
  void concurrentConversationCreation_createsExactlyOneConversation() throws Exception {
    User alice = createUser("Conv Alice");
    User bob = createUser("Conv Bob");

    int threadCount = 8;
    ExecutorService executor = Executors.newFixedThreadPool(threadCount);
    CountDownLatch startLatch = new CountDownLatch(1);
    CountDownLatch doneLatch = new CountDownLatch(threadCount);

    List<UUID> createdConvIds = Collections.synchronizedList(new ArrayList<>());

    for (int i = 0; i < threadCount; i++) {
      final boolean aliceFirst = (i % 2 == 0);
      executor.submit(
          () -> {
            try {
              startLatch.await();
              var conv =
                  aliceFirst
                      ? conversationService.create(alice.getId(), bob.getId())
                      : conversationService.create(bob.getId(), alice.getId());
              createdConvIds.add(conv.getId());
            } catch (Exception e) {
              e.printStackTrace();
            } finally {
              doneLatch.countDown();
            }
          });
    }

    startLatch.countDown();
    assertTrue(doneLatch.await(10, TimeUnit.SECONDS));
    executor.shutdown();

    assertEquals(
        threadCount,
        createdConvIds.size(),
        "All threads must complete without unhandled exception");
    UUID firstId = createdConvIds.get(0);
    for (UUID id : createdConvIds) {
      assertEquals(firstId, id, "All concurrent calls must return the same conversation ID");
    }

    // Verify DB only has 1 conversation between them
    UUID u1 = alice.getId().compareTo(bob.getId()) < 0 ? alice.getId() : bob.getId();
    UUID u2 = alice.getId().compareTo(bob.getId()) < 0 ? bob.getId() : alice.getId();
    var existing = conversationRepo.findExistingBetweenUsers(u1, u2);
    assertEquals(1, existing.size(), "Only 1 conversation record should exist in the database");
  }
}
