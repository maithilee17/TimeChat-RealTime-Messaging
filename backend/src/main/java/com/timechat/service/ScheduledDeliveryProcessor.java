package com.timechat.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.domain.OutboxEvent;
import com.timechat.domain.ScheduledStatus;
import com.timechat.repository.OutboxEventRepository;
import com.timechat.repository.ScheduledMessageRepository;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ScheduledDeliveryProcessor {
  private static final Logger log = LoggerFactory.getLogger(ScheduledDeliveryProcessor.class);

  private final ScheduledMessageRepository schedules;
  private final MessageService messages;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;

  public ScheduledDeliveryProcessor(ScheduledMessageRepository s, MessageService m) {
    this(s, m, null, null, null);
  }

  @org.springframework.beans.factory.annotation.Autowired
  public ScheduledDeliveryProcessor(
      ScheduledMessageRepository s,
      MessageService m,
      OutboxEventRepository outbox,
      ObjectMapper json,
      ApiMapper mapper) {
    this.schedules = s;
    this.messages = m;
    this.outbox = outbox;
    this.json = json;
    this.mapper = mapper;
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void deliver(UUID id) {
    deliver(id, null);
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void deliver(UUID id, Instant expectedLeaseExpiresAt) {
    var s = schedules.findWithMembersById(id).or(() -> schedules.findById(id)).orElse(null);
    if (s == null || s.getStatus() != ScheduledStatus.PROCESSING) return;

    // Verify claim ownership: if a specific lease token was expected, verify it matches
    if (expectedLeaseExpiresAt != null) {
      if (s.getLeaseExpiresAt() == null || !s.getLeaseExpiresAt().equals(expectedLeaseExpiresAt)) {
        // Stale worker: claim ownership was lost or reclaimed by another worker
        return;
      }
    }

    // Verify lease has not expired
    if (s.getLeaseExpiresAt() != null && s.getLeaseExpiresAt().isBefore(Instant.now())) {
      return;
    }

    // Idempotently persist chat message and produce outbox event
    messages.persist(s.getConversation().getId(), s.getSender().getId(), s.getContent(), s.getId());

    var now = Instant.now();
    // Atomically transition to SENT only if status is still PROCESSING and lease matches
    int updated =
        (expectedLeaseExpiresAt != null)
            ? schedules.markSentIfProcessing(id, expectedLeaseExpiresAt, now)
            : schedules.markSentIfProcessing(id, now);
    if (updated == 0) {
      throw new IllegalStateException(
          "Stale lease: scheduled message " + id + " was modified or reclaimed by another worker");
    }

    s.setStatus(ScheduledStatus.SENT);
    s.setDeliveredAt(now);
    s.setLeaseExpiresAt(null);
    s.setProcessingStartedAt(null);
    s.setFailureReason(null);
    s.setUpdatedAt(now);

    if (outbox != null && json != null && mapper != null) {
      var event = new OutboxEvent();
      event.setAggregateType("SCHEDULE");
      event.setAggregateId(s.getId());
      event.setEventType("SCHEDULE_SENT");
      try {
        event.setPayloadJson(json.writeValueAsString(mapper.scheduled(s, s.getSender().getId())));
        outbox.save(event);
      } catch (Exception e) {
        log.warn(
            "Failed to create SCHEDULE_SENT outbox event for {}: {}", s.getId(), e.getMessage());
      }
    }
  }
}
