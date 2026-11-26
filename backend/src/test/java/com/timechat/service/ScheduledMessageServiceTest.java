package com.timechat.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.api.dto.ApiDtos.ScheduleSummaryResponse;
import com.timechat.domain.*;
import com.timechat.repository.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.*;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageImpl;
import org.springframework.web.server.ResponseStatusException;

@ExtendWith(MockitoExtension.class)
class ScheduledMessageServiceTest {
  @Mock ScheduledMessageRepository schedules;
  @Mock ConversationService conversations;
  @Mock UserRepository users;
  @Mock OutboxEventRepository outbox;
  @Mock ObjectMapper json;
  @Mock ApiMapper mapper;
  @InjectMocks ScheduledMessageService service;

  @Test
  void rejectsPastDelivery() {
    assertThrows(
        ResponseStatusException.class,
        () ->
            service.create(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "hello",
                Instant.now().minusSeconds(1),
                "UTC"));
    verifyNoInteractions(conversations);
  }

  @Test
  void rejectsInvalidTimezone() {
    assertThrows(
        ResponseStatusException.class,
        () ->
            service.create(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "hello",
                Instant.now().plusSeconds(60),
                "Invalid/Timezone"));
    verifyNoInteractions(conversations);
  }

  @Test
  void acceptsAsiaKolkataAndTimezoneStorage() {
    var sender = UUID.randomUUID();
    var conversationId = UUID.randomUUID();
    var u = new User();
    u.setId(sender);
    var c = new Conversation();
    c.setId(conversationId);
    when(conversations.requireWithMembers(conversationId, sender)).thenReturn(c);
    when(users.findById(sender)).thenReturn(Optional.of(u));
    when(schedules.save(any())).thenAnswer(i -> i.getArgument(0));

    var when = Instant.now().plusSeconds(3600);
    var result = service.create(sender, conversationId, "hello", when, "Asia/Kolkata");
    assertEquals(ScheduledStatus.SCHEDULED, result.getStatus());
    assertEquals("Asia/Kolkata", result.getRequestedTimezone());
    assertEquals(when, result.getScheduledFor());
  }

  @Test
  void persistsFutureMessage() {
    var sender = UUID.randomUUID();
    var conversationId = UUID.randomUUID();
    var u = new User();
    u.setId(sender);
    var c = new Conversation();
    c.setId(conversationId);
    when(conversations.requireWithMembers(conversationId, sender)).thenReturn(c);
    when(users.findById(sender)).thenReturn(Optional.of(u));
    when(schedules.save(any())).thenAnswer(i -> i.getArgument(0));

    var result =
        service.create(sender, conversationId, " hello ", Instant.now().plusSeconds(60), "UTC");
    assertEquals(ScheduledStatus.SCHEDULED, result.getStatus());
    assertEquals("hello", result.getContent());
    assertEquals(result.getScheduledFor(), result.getNextAttemptAt());
  }

  @Test
  void updatePreservesInstantAndValidatesTimezone() {
    var sender = UUID.randomUUID();
    var id = UUID.randomUUID();
    var when = Instant.now().plusSeconds(7200);
    var s = new ScheduledMessage();
    s.setId(id);
    s.setScheduledFor(when);
    s.setRequestedTimezone("America/New_York");
    when(schedules.updateIfScheduled(id, sender, "updated", when, "America/New_York"))
        .thenReturn(1);
    when(schedules.findByIdAndSenderId(id, sender)).thenReturn(Optional.of(s));

    var updated = service.update(sender, id, "updated", when, "America/New_York");
    assertEquals(when, updated.getScheduledFor());
    assertEquals("America/New_York", updated.getRequestedTimezone());
  }

  @Test
  void updateRejectsPastDelivery() {
    assertThrows(
        ResponseStatusException.class,
        () ->
            service.update(
                UUID.randomUUID(),
                UUID.randomUUID(),
                "updated",
                Instant.now().minusSeconds(10),
                "America/New_York"));
    verifyNoInteractions(schedules);
  }

  @Test
  void cancellationLosesRaceAfterClaim() {
    var id = UUID.randomUUID();
    var sender = UUID.randomUUID();
    when(schedules.cancelIfScheduled(id, sender)).thenReturn(0);
    assertThrows(ResponseStatusException.class, () -> service.cancel(sender, id));
  }

  @Test
  void searchDelegatesToRepositoryWithDeterministicSort() {
    var sender = UUID.randomUUID();
    var page = new PageImpl<ScheduledMessage>(List.of());
    when(schedules.searchScheduledMessages(
            eq(sender), eq(ScheduledStatus.SCHEDULED), eq("test"), any()))
        .thenReturn(page);

    var result = service.search(sender, "SCHEDULED", "test", 0, 20, "scheduledFor,desc");
    assertNotNull(result);
    verify(schedules)
        .searchScheduledMessages(eq(sender), eq(ScheduledStatus.SCHEDULED), eq("test"), any());
  }

  @Test
  void summaryAggregatesStatusCountsAccurately() {
    var sender = UUID.randomUUID();
    List<Object[]> rows =
        List.of(
            new Object[] {ScheduledStatus.SCHEDULED, 3L},
            new Object[] {ScheduledStatus.PROCESSING, 1L},
            new Object[] {ScheduledStatus.SENT, 5L},
            new Object[] {ScheduledStatus.FAILED, 2L},
            new Object[] {ScheduledStatus.CANCELLED, 1L});
    when(schedules.countByStatusForSender(sender)).thenReturn(rows);

    ScheduleSummaryResponse summary = service.summary(sender);
    assertEquals(3, summary.scheduled());
    assertEquals(1, summary.processing());
    assertEquals(5, summary.sent());
    assertEquals(2, summary.failed());
    assertEquals(1, summary.cancelled());
    assertEquals(12, summary.total());
  }

  @Test
  void retrySucceedsForFailedScheduleAndResetsState() {
    var sender = UUID.randomUUID();
    var id = UUID.randomUUID();
    var convId = UUID.randomUUID();
    var c = new Conversation();
    c.setId(convId);

    var failedMsg = new ScheduledMessage();
    failedMsg.setId(id);
    failedMsg.setConversation(c);
    failedMsg.setStatus(ScheduledStatus.FAILED);
    failedMsg.setAttempts(3);
    failedMsg.setRequestedTimezone("UTC");

    var retriedMsg = new ScheduledMessage();
    retriedMsg.setId(id);
    retriedMsg.setConversation(c);
    retriedMsg.setStatus(ScheduledStatus.SCHEDULED);
    retriedMsg.setAttempts(0);
    retriedMsg.setRequestedTimezone("UTC");

    when(schedules.findByIdAndSenderId(id, sender))
        .thenReturn(Optional.of(failedMsg))
        .thenReturn(Optional.of(retriedMsg));
    when(conversations.requireWithMembers(convId, sender)).thenReturn(c);
    when(schedules.retryIfFailed(eq(id), eq(sender), any(Instant.class), eq("UTC"))).thenReturn(1);

    var result = service.retry(sender, id, null, null);
    assertEquals(ScheduledStatus.SCHEDULED, result.getStatus());
    assertEquals(0, result.getAttempts());
    verify(schedules).retryIfFailed(eq(id), eq(sender), any(Instant.class), eq("UTC"));
  }

  @Test
  void retryRejectsNonFailedSchedule() {
    var sender = UUID.randomUUID();
    var id = UUID.randomUUID();
    var c = new Conversation();
    var scheduledMsg = new ScheduledMessage();
    scheduledMsg.setId(id);
    scheduledMsg.setConversation(c);
    scheduledMsg.setStatus(ScheduledStatus.SCHEDULED);

    when(schedules.findByIdAndSenderId(id, sender)).thenReturn(Optional.of(scheduledMsg));

    assertThrows(ResponseStatusException.class, () -> service.retry(sender, id, null, null));
    verify(schedules, never()).retryIfFailed(any(), any(), any(), any());
  }
}
