package com.timechat.service;

import static org.springframework.http.HttpStatus.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.api.dto.ApiDtos.ScheduleSummaryResponse;
import com.timechat.domain.*;
import com.timechat.repository.*;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ScheduledMessageService {
  private static final Logger log = LoggerFactory.getLogger(ScheduledMessageService.class);

  private final ScheduledMessageRepository schedules;
  private final ConversationService conversations;
  private final UserRepository users;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;

  public ScheduledMessageService(
      ScheduledMessageRepository s,
      ConversationService c,
      UserRepository u,
      OutboxEventRepository outbox,
      ObjectMapper json,
      ApiMapper mapper) {
    this.schedules = s;
    this.conversations = c;
    this.users = u;
    this.outbox = outbox;
    this.json = json;
    this.mapper = mapper;
  }

  private void validateFutureAndTz(Instant when, String timezone) {
    if (!when.isAfter(Instant.now().plusSeconds(2))) {
      throw new ResponseStatusException(BAD_REQUEST, "Delivery time must be in the future");
    }
    try {
      ZoneId.of(timezone);
    } catch (Exception e) {
      throw new ResponseStatusException(BAD_REQUEST, "Invalid timezone");
    }
  }

  private void emitOutbox(ScheduledMessage s, String type, UUID sender) {
    try {
      var event = new OutboxEvent();
      event.setAggregateType("SCHEDULE");
      event.setAggregateId(s.getId());
      event.setEventType(type);
      event.setPayloadJson(json.writeValueAsString(mapper.scheduled(s, sender)));
      outbox.save(event);
    } catch (Exception e) {
      log.warn(
          "Failed to create outbox event {} for schedule {}: {}", type, s.getId(), e.getMessage());
    }
  }

  @Transactional
  public ScheduledMessage create(
      UUID sender, UUID conversationId, String content, Instant when, String timezone) {
    validateFutureAndTz(when, timezone);
    var c = conversations.requireWithMembers(conversationId, sender);
    var s = new ScheduledMessage();
    s.setConversation(c);
    s.setSender(users.findById(sender).orElseThrow());
    s.setContent(content.trim());
    s.setScheduledFor(when);
    s.setNextAttemptAt(when);
    s.setRequestedTimezone(timezone);
    s.setStatus(ScheduledStatus.SCHEDULED);
    s = schedules.save(s);
    emitOutbox(s, "SCHEDULE_CREATED", sender);
    return s;
  }

  @Transactional(readOnly = true)
  public Page<ScheduledMessage> list(UUID sender, Pageable p) {
    return schedules.findBySenderId(sender, p);
  }

  @Transactional(readOnly = true)
  public Page<ScheduledMessage> search(
      UUID sender, String statusStr, String query, int page, int size, String sortParam) {
    ScheduledStatus status = null;
    if (statusStr != null && !statusStr.isBlank() && !"ALL".equalsIgnoreCase(statusStr)) {
      try {
        status = ScheduledStatus.valueOf(statusStr.toUpperCase().trim());
      } catch (IllegalArgumentException e) {
        throw new ResponseStatusException(BAD_REQUEST, "Invalid schedule status: " + statusStr);
      }
    }

    Sort sort = resolveSort(sortParam);
    Pageable pageable = PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size)), sort);
    String trimmedQuery = query != null ? query.trim() : "";
    return schedules.searchScheduledMessages(sender, status, trimmedQuery, pageable);
  }

  private Sort resolveSort(String sortParam) {
    if (sortParam == null || sortParam.isBlank()) {
      return Sort.by(Sort.Order.asc("scheduledFor"), Sort.Order.asc("id"));
    }
    String[] parts = sortParam.split(",");
    String property = parts[0].trim();
    Sort.Direction direction =
        (parts.length > 1 && "desc".equalsIgnoreCase(parts[1].trim()))
            ? Sort.Direction.DESC
            : Sort.Direction.ASC;

    if (!"scheduledFor".equalsIgnoreCase(property) && !"createdAt".equalsIgnoreCase(property)) {
      property = "scheduledFor";
    }
    return Sort.by(new Sort.Order(direction, property), new Sort.Order(direction, "id"));
  }

  @Transactional(readOnly = true)
  public ScheduleSummaryResponse summary(UUID sender) {
    var counts = schedules.countByStatusForSender(sender);
    long scheduled = 0, processing = 0, sent = 0, failed = 0, cancelled = 0;
    for (Object[] row : counts) {
      var st = (ScheduledStatus) row[0];
      long count = ((Number) row[1]).longValue();
      switch (st) {
        case SCHEDULED -> scheduled = count;
        case PROCESSING -> processing = count;
        case SENT -> sent = count;
        case FAILED -> failed = count;
        case CANCELLED -> cancelled = count;
      }
    }
    long total = scheduled + processing + sent + failed + cancelled;
    return new ScheduleSummaryResponse(scheduled, processing, sent, failed, cancelled, total);
  }

  @Transactional(readOnly = true)
  public ScheduledMessage get(UUID sender, UUID id) {
    return schedules
        .findByIdAndSenderId(id, sender)
        .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Scheduled message not found"));
  }

  @Transactional
  public ScheduledMessage update(
      UUID sender, UUID id, String content, Instant when, String timezone) {
    validateFutureAndTz(when, timezone);
    if (schedules.updateIfScheduled(id, sender, content.trim(), when, timezone) == 0) {
      throw new ResponseStatusException(CONFLICT, "Only pending scheduled messages can be edited");
    }
    var updated = get(sender, id);
    emitOutbox(updated, "SCHEDULE_UPDATED", sender);
    return updated;
  }

  @Transactional
  public void cancel(UUID sender, UUID id) {
    if (schedules.cancelIfScheduled(id, sender) == 0) {
      throw new ResponseStatusException(
          CONFLICT, "Only pending scheduled messages can be cancelled");
    }
    var cancelled = get(sender, id);
    emitOutbox(cancelled, "SCHEDULE_CANCELLED", sender);
  }

  @Transactional
  public ScheduledMessage retry(
      UUID sender, UUID id, Instant requestedWhen, String requestedTimezone) {
    var existing =
        schedules
            .findByIdAndSenderId(id, sender)
            .orElseThrow(
                () -> new ResponseStatusException(NOT_FOUND, "Scheduled message not found"));

    if (existing.getStatus() != ScheduledStatus.FAILED) {
      throw new ResponseStatusException(CONFLICT, "Only failed scheduled messages can be retried");
    }

    // Validate conversation membership still active
    conversations.requireWithMembers(existing.getConversation().getId(), sender);

    String timezone =
        (requestedTimezone != null && !requestedTimezone.isBlank())
            ? requestedTimezone.trim()
            : existing.getRequestedTimezone();
    try {
      ZoneId.of(timezone);
    } catch (Exception e) {
      throw new ResponseStatusException(BAD_REQUEST, "Invalid timezone");
    }

    Instant scheduledTime;
    if (requestedWhen != null) {
      if (!requestedWhen.isAfter(Instant.now().plusSeconds(2))) {
        throw new ResponseStatusException(BAD_REQUEST, "New delivery time must be in the future");
      }
      scheduledTime = requestedWhen;
    } else {
      // Immediate retry
      scheduledTime = Instant.now();
    }

    int updated = schedules.retryIfFailed(id, sender, scheduledTime, timezone);
    if (updated == 0) {
      throw new ResponseStatusException(
          CONFLICT, "Failed to retry scheduled message; status may have changed");
    }

    var retried = get(sender, id);
    emitOutbox(retried, "SCHEDULE_RETRIED", sender);
    return retried;
  }
}
