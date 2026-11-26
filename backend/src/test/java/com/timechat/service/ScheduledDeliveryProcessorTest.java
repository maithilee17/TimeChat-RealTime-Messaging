package com.timechat.service;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

import com.timechat.domain.*;
import com.timechat.repository.ScheduledMessageRepository;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;

class ScheduledDeliveryProcessorTest {

  @Test
  void processingBecomesSentAndUsesStableIdempotencyKey() {
    var repo = mock(ScheduledMessageRepository.class);
    var messages = mock(MessageService.class);
    var user = new User();
    user.setId(UUID.randomUUID());
    var c = new Conversation();
    c.setId(UUID.randomUUID());
    var s = new ScheduledMessage();
    s.setId(UUID.randomUUID());
    s.setSender(user);
    s.setConversation(c);
    s.setContent("on time");
    s.setStatus(ScheduledStatus.PROCESSING);
    s.setLeaseExpiresAt(Instant.now().plusSeconds(60));

    when(repo.findById(s.getId())).thenReturn(Optional.of(s));
    when(repo.markSentIfProcessing(eq(s.getId()), any())).thenReturn(1);

    new ScheduledDeliveryProcessor(repo, messages).deliver(s.getId());

    verify(messages).persist(c.getId(), user.getId(), "on time", s.getId());
    verify(repo).markSentIfProcessing(eq(s.getId()), any());
  }

  @Test
  void staleWorkerFailingMarkSentThrowsToRollbackTransaction() {
    var repo = mock(ScheduledMessageRepository.class);
    var messages = mock(MessageService.class);
    var user = new User();
    user.setId(UUID.randomUUID());
    var c = new Conversation();
    c.setId(UUID.randomUUID());
    var s = new ScheduledMessage();
    s.setId(UUID.randomUUID());
    s.setSender(user);
    s.setConversation(c);
    s.setContent("on time");
    s.setStatus(ScheduledStatus.PROCESSING);
    s.setLeaseExpiresAt(Instant.now().plusSeconds(60));

    when(repo.findById(s.getId())).thenReturn(Optional.of(s));
    when(repo.markSentIfProcessing(eq(s.getId()), any())).thenReturn(0);

    var processor = new ScheduledDeliveryProcessor(repo, messages);
    assertThrows(IllegalStateException.class, () -> processor.deliver(s.getId()));

    verify(messages).persist(c.getId(), user.getId(), "on time", s.getId());
  }

  @Test
  void duplicateWorkerCallAfterSentIsNoop() {
    var repo = mock(ScheduledMessageRepository.class);
    var messages = mock(MessageService.class);
    var s = new ScheduledMessage();
    s.setStatus(ScheduledStatus.SENT);
    var id = UUID.randomUUID();

    when(repo.findById(id)).thenReturn(Optional.of(s));

    new ScheduledDeliveryProcessor(repo, messages).deliver(id);

    verifyNoInteractions(messages);
    verify(repo, never()).markSentIfProcessing(any(), any());
  }

  @Test
  void staleWorkerWithMismatchedLeaseIsNoop() {
    var repo = mock(ScheduledMessageRepository.class);
    var messages = mock(MessageService.class);
    var s = new ScheduledMessage();
    s.setId(UUID.randomUUID());
    s.setStatus(ScheduledStatus.PROCESSING);
    Instant leaseT2 = Instant.now().plusSeconds(120);
    s.setLeaseExpiresAt(leaseT2); // Reclaimed by Worker 2 with lease T2

    when(repo.findById(s.getId())).thenReturn(Optional.of(s));

    Instant staleLeaseT1 = Instant.now().plusSeconds(30);
    new ScheduledDeliveryProcessor(repo, messages).deliver(s.getId(), staleLeaseT1);

    // Stale worker must NOT persist or touch the job
    verifyNoInteractions(messages);
    verify(repo, never()).markSentIfProcessing(any(), any(Instant.class));
  }
}
