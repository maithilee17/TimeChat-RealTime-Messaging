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
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ScheduledFailureService {
  private static final Logger log = LoggerFactory.getLogger(ScheduledFailureService.class);

  private final ScheduledMessageRepository schedules;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;
  private final int max;

  public ScheduledFailureService(ScheduledMessageRepository s, int max) {
    this(s, null, null, null, max);
  }

  @org.springframework.beans.factory.annotation.Autowired
  public ScheduledFailureService(
      ScheduledMessageRepository s,
      OutboxEventRepository outbox,
      ObjectMapper json,
      ApiMapper mapper,
      @Value("${timechat.scheduler.max-attempts}") int max) {
    this.schedules = s;
    this.outbox = outbox;
    this.json = json;
    this.mapper = mapper;
    this.max = max;
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void failed(UUID id, Exception error) {
    failed(id, null, error);
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public void failed(UUID id, Instant expectedLeaseExpiresAt, Exception error) {
    var s = schedules.findWithMembersById(id).or(() -> schedules.findById(id)).orElse(null);
    if (s == null || s.getStatus() != ScheduledStatus.PROCESSING) return;

    // Verify claim ownership: stale worker must not fail another worker's active job
    if (expectedLeaseExpiresAt != null) {
      if (s.getLeaseExpiresAt() == null || !s.getLeaseExpiresAt().equals(expectedLeaseExpiresAt)) {
        return;
      }
    }

    var text = error.getClass().getSimpleName() + ": " + String.valueOf(error.getMessage());
    s.setFailureReason(text.substring(0, Math.min(500, text.length())));
    s.setLeaseExpiresAt(null);
    s.setProcessingStartedAt(null);
    s.setUpdatedAt(Instant.now());

    if (s.getAttempts() >= max) {
      s.setStatus(ScheduledStatus.FAILED);
      s.setFailedAt(Instant.now());
      if (outbox != null && json != null && mapper != null) {
        var event = new OutboxEvent();
        event.setAggregateType("SCHEDULE");
        event.setAggregateId(s.getId());
        event.setEventType("SCHEDULE_FAILED");
        try {
          event.setPayloadJson(json.writeValueAsString(mapper.scheduled(s, s.getSender().getId())));
          outbox.save(event);
        } catch (Exception e) {
          log.warn(
              "Failed to create SCHEDULE_FAILED outbox event for {}: {}",
              s.getId(),
              e.getMessage());
        }
      }
    } else {
      s.setStatus(ScheduledStatus.SCHEDULED);
      long seconds = Math.min(300L, 1L << Math.min(8, s.getAttempts()));
      s.setNextAttemptAt(Instant.now().plusSeconds(seconds));
    }
    schedules.saveAndFlush(s);
  }
}
