package com.timechat.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.domain.*;
import com.timechat.repository.*;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.MessagingException;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(
    properties = {
      "timechat.outbox.poll-ms=600000",
      "timechat.scheduler.poll-ms=600000",
      "timechat.outbox.max-attempts=4",
      "timechat.outbox.batch-size=20"
    })
class PostgresOutboxPublisherIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_outbox_test")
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
  @Autowired MessageRepository messages;
  @Autowired OutboxEventRepository outbox;
  @Autowired JdbcTemplate jdbc;
  @Autowired OutboxPublisher publisher;

  @MockBean SimpMessagingTemplate broker;

  private User alice;
  private User bob;
  private Conversation conversation;

  @BeforeEach
  void setUp() {
    Mockito.reset(broker);
    alice = new User();
    alice.setEmail("outbox-a-" + UUID.randomUUID() + "@example.test");
    alice.setDisplayName("Alice");
    alice.setPasswordHash("pass");
    alice.setTimezone("UTC");
    alice = users.save(alice);

    bob = new User();
    bob.setEmail("outbox-b-" + UUID.randomUUID() + "@example.test");
    bob.setDisplayName("Bob");
    bob.setPasswordHash("pass");
    bob.setTimezone("UTC");
    bob = users.save(bob);

    conversation = new Conversation();
    conversation.setCreatedBy(alice);
    conversation.getMembers().add(alice);
    conversation.getMembers().add(bob);
    conversation = conversations.save(conversation);
  }

  private OutboxEvent createEventForMessage(
      String content, int attempts, Instant publishedAt, Instant failedAt) {
    var m = new Message();
    m.setConversation(conversation);
    m.setSender(alice);
    m.setContent(content);
    m = messages.save(m);

    var event = new OutboxEvent();
    event.setAggregateType("MESSAGE");
    event.setAggregateId(m.getId());
    event.setEventType("MESSAGE_CREATED");
    event.setPayloadJson("{\"id\":\"" + m.getId() + "\",\"content\":\"" + content + "\"}");
    event.setAttempts(attempts);
    event.setPublishedAt(publishedAt);
    event.setFailedAt(failedAt);
    event.setAvailableAt(Instant.now().minusSeconds(1));
    return outbox.saveAndFlush(event);
  }

  @Test
  void successfulPublicationMarksEventPublishedAndIncrementsAttempts() {
    var event = createEventForMessage("Hello outbox", 0, null, null);

    publisher.publish();

    verify(broker)
        .convertAndSend(
            eq("/topic/conversations/" + conversation.getId()), eq(event.getPayloadJson()));
    verify(broker)
        .convertAndSendToUser(
            eq(alice.getId().toString()), eq("/queue/inbox"), any(InboxEvent.class));
    verify(broker)
        .convertAndSendToUser(
            eq(bob.getId().toString()), eq("/queue/inbox"), any(InboxEvent.class));

    var saved = outbox.findById(event.getId()).orElseThrow();
    assertNotNull(saved.getPublishedAt(), "published_at must be populated");
    assertNull(saved.getFailedAt(), "failed_at must remain null");
    assertEquals(1, saved.getAttempts());
    assertNull(saved.getLastError());
  }

  @Test
  void temporaryPublicationFailureSchedulesRetryWithBackoff() {
    doThrow(new MessagingException("STOMP broker temporarily unreachable"))
        .when(broker)
        .convertAndSend(anyString(), anyString());

    var event = createEventForMessage("Retryable message", 1, null, null);

    publisher.publish();

    var saved = outbox.findById(event.getId()).orElseThrow();
    assertNull(saved.getPublishedAt(), "Should not be published");
    assertNull(saved.getFailedAt(), "Should not be terminally failed yet (attempt 2 < max 4)");
    assertEquals(2, saved.getAttempts());
    assertNotNull(saved.getLastError());
    assertTrue(saved.getLastError().contains("MessagingException"));
    assertTrue(
        saved.getAvailableAt().isAfter(Instant.now()),
        "available_at must be scheduled in the future");
  }

  @Test
  void maximumAttemptExhaustionTransitionsToTerminalFailure() {
    doThrow(new MessagingException("Broker permanently failing"))
        .when(broker)
        .convertAndSend(anyString(), anyString());

    // Event is at attempt 3; configured max is 4
    var event = createEventForMessage("Failing message", 3, null, null);

    publisher.publish();

    var saved = outbox.findById(event.getId()).orElseThrow();
    assertNull(saved.getPublishedAt());
    assertNotNull(saved.getFailedAt(), "failed_at must be populated on terminal exhaustion");
    assertEquals(4, saved.getAttempts(), "Attempts reached max-attempts (4)");
    assertNotNull(saved.getLastError());
    assertTrue(saved.getLastError().contains("Broker permanently failing"));
  }

  @Test
  void terminallyFailedEventsAreExcludedFromNormalPublishing() {
    // Event that already terminally failed
    var failedEvent =
        createEventForMessage("Already exhausted", 4, null, Instant.now().minusSeconds(10));

    // Broker works fine now
    doNothing().when(broker).convertAndSend(anyString(), anyString());

    publisher.publish();

    // Verify broker was NEVER invoked for this exhausted event
    verify(broker, never()).convertAndSend(anyString(), anyString());

    var saved = outbox.findById(failedEvent.getId()).orElseThrow();
    assertNull(saved.getPublishedAt());
    assertNotNull(saved.getFailedAt());
    assertEquals(4, saved.getAttempts());
  }

  @Test
  void preservationOfExistingPendingAndPublishedEvents() {
    var published =
        createEventForMessage("Already published", 1, Instant.now().minusSeconds(60), null);
    var pending = createEventForMessage("Pending message", 0, null, null);

    publisher.publish();

    // Broker only called for the pending event
    verify(broker, times(1)).convertAndSend(anyString(), anyString());
    verify(broker)
        .convertAndSend(
            eq("/topic/conversations/" + conversation.getId()), eq(pending.getPayloadJson()));

    // Published event unchanged
    var publishedAfter = outbox.findById(published.getId()).orElseThrow();
    assertEquals(
        published.getPublishedAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS),
        publishedAfter.getPublishedAt().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
    assertEquals(1, publishedAfter.getAttempts());

    // Pending event now published
    var pendingAfter = outbox.findById(pending.getId()).orElseThrow();
    assertNotNull(pendingAfter.getPublishedAt());
    assertEquals(1, pendingAfter.getAttempts());
  }

  @Test
  void newConversationOutboxEventPublishesToMembersUserInbox() {
    var event = new OutboxEvent();
    event.setAggregateType("CONVERSATION");
    event.setAggregateId(conversation.getId());
    event.setEventType("CONVERSATION_CREATED");
    event.setPayloadJson("{\"id\":\"" + conversation.getId() + "\"}");
    event.setAttempts(0);
    event.setAvailableAt(Instant.now().minusSeconds(1));
    outbox.saveAndFlush(event);

    publisher.publish();

    verify(broker)
        .convertAndSendToUser(
            eq(alice.getId().toString()), eq("/queue/inbox"), any(InboxConversationEvent.class));
    verify(broker)
        .convertAndSendToUser(
            eq(bob.getId().toString()), eq("/queue/inbox"), any(InboxConversationEvent.class));

    var saved = outbox.findById(event.getId()).orElseThrow();
    assertNotNull(saved.getPublishedAt());
    assertEquals(1, saved.getAttempts());
  }
}
