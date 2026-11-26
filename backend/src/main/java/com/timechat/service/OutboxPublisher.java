package com.timechat.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.dto.ApiDtos.*;
import com.timechat.repository.MessageRepository;
import java.time.Instant;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(
    name = "timechat.workers.enabled",
    havingValue = "true",
    matchIfMissing = true)
public class OutboxPublisher {
  private static final Logger log = LoggerFactory.getLogger(OutboxPublisher.class);

  private final JdbcTemplate jdbc;
  private final SimpMessagingTemplate broker;
  private final MessageRepository messageRepo;
  private final ObjectMapper json;
  private final int batch;
  private final int max;

  record Row(
      UUID id,
      String aggregateType,
      UUID aggregateId,
      String eventType,
      String payloadJson,
      int attempts) {}

  public OutboxPublisher(
      JdbcTemplate jdbc,
      SimpMessagingTemplate broker,
      MessageRepository messageRepo,
      ObjectMapper json,
      @Value("${timechat.outbox.batch-size}") int batch,
      @Value("${timechat.outbox.max-attempts}") int max) {
    this.jdbc = jdbc;
    this.broker = broker;
    this.messageRepo = messageRepo;
    this.json = json;
    this.batch = batch;
    this.max = max;
  }

  @Scheduled(fixedDelayString = "${timechat.outbox.poll-ms}")
  @Transactional
  public void publish() {
    var sql =
        """
            SELECT o.id, o.aggregate_type, o.aggregate_id, o.event_type, o.payload_json, o.attempts
            FROM outbox_events o
            WHERE o.published_at IS NULL
              AND o.failed_at IS NULL
              AND o.available_at <= now()
              AND o.attempts < ?
            ORDER BY o.created_at
            FOR UPDATE OF o SKIP LOCKED
            LIMIT ?
            """;

    var rows =
        jdbc.query(
            sql,
            (r, n) ->
                new Row(
                    r.getObject(1, UUID.class),
                    r.getString(2),
                    r.getObject(3, UUID.class),
                    r.getString(4),
                    r.getString(5),
                    r.getInt(6)),
            max,
            batch);

    for (var row : rows) {
      try {
        processEvent(row);
        jdbc.update(
            "UPDATE outbox_events SET published_at=now(), attempts=attempts+1, last_error=NULL WHERE id=?",
            row.id());
      } catch (Exception e) {
        int newAttempts = row.attempts() + 1;
        var text = e.getClass().getSimpleName() + ": " + String.valueOf(e.getMessage());
        String trimmedError = text.substring(0, Math.min(500, text.length()));

        if (newAttempts >= max) {
          jdbc.update(
              "UPDATE outbox_events SET attempts=?, failed_at=now(), last_error=? WHERE id=?",
              newAttempts,
              trimmedError,
              row.id());
          log.error(
              "Outbox event {} terminally failed after {} attempts for aggregate {} ({}): {}",
              row.id(),
              newAttempts,
              row.aggregateId(),
              row.aggregateType(),
              trimmedError);
        } else {
          long delay = Math.min(300L, 1L << Math.min(8, newAttempts));
          jdbc.update(
              "UPDATE outbox_events SET attempts=?, last_error=?, available_at=now() + (? * interval '1 second') WHERE id=?",
              newAttempts,
              trimmedError,
              delay,
              row.id());
          log.warn(
              "Outbox publish failed for event {} (attempt {}/{}): {}",
              row.id(),
              newAttempts,
              max,
              trimmedError);
        }
      }
    }
  }

  private void processEvent(Row row) throws Exception {
    if ("MESSAGE".equalsIgnoreCase(row.aggregateType())) {
      // Find conversation ID for this message
      var convIds =
          jdbc.query(
              "SELECT conversation_id FROM messages WHERE id = ?",
              (rs, i) -> rs.getObject(1, UUID.class),
              row.aggregateId());
      if (convIds.isEmpty()) {
        log.warn("Message {} not found for outbox event {}", row.aggregateId(), row.id());
        return;
      }
      UUID conversationId = convIds.get(0);

      // 1. Publish to active conversation topic
      broker.convertAndSend("/topic/conversations/" + conversationId, row.payloadJson());

      // 2. Publish to user-specific inbox queues for each conversation member
      var memberIds =
          jdbc.query(
              "SELECT user_id FROM conversation_members WHERE conversation_id = ?",
              (rs, i) -> rs.getObject(1, UUID.class),
              conversationId);

      MessageResponse messageResponse = null;
      try {
        messageResponse = json.readValue(row.payloadJson(), MessageResponse.class);
      } catch (Exception e) {
        log.debug("Payload not full MessageResponse: {}", e.getMessage());
      }

      Instant sentAt =
          (messageResponse != null && messageResponse.sentAt() != null)
              ? messageResponse.sentAt()
              : Instant.now();

      for (UUID memberId : memberIds) {
        long unread = messageRepo.countUnread(conversationId, memberId);
        var inboxEvent =
            new InboxEvent("INBOX_MESSAGE", conversationId, messageResponse, sentAt, unread);
        broker.convertAndSendToUser(memberId.toString(), "/queue/inbox", inboxEvent);
      }
    } else if ("CONVERSATION".equalsIgnoreCase(row.aggregateType())) {
      UUID conversationId = row.aggregateId();
      var memberIds =
          jdbc.query(
              "SELECT user_id FROM conversation_members WHERE conversation_id = ?",
              (rs, i) -> rs.getObject(1, UUID.class),
              conversationId);

      ConversationResponse convResponse = null;
      try {
        convResponse = json.readValue(row.payloadJson(), ConversationResponse.class);
      } catch (Exception e) {
        log.debug("Payload not full ConversationResponse: {}", e.getMessage());
      }

      for (UUID memberId : memberIds) {
        long unread = messageRepo.countUnread(conversationId, memberId);
        var personalizedConv =
            convResponse != null
                ? new ConversationResponse(
                    convResponse.id(),
                    convResponse.members(),
                    convResponse.createdAt(),
                    convResponse.updatedAt(),
                    convResponse.lastMessage(),
                    convResponse.lastMessageAt(),
                    unread)
                : null;
        var inboxEvent = new InboxConversationEvent("INBOX_CONVERSATION_CREATED", personalizedConv);
        broker.convertAndSendToUser(memberId.toString(), "/queue/inbox", inboxEvent);
      }
    } else if ("SCHEDULE".equalsIgnoreCase(row.aggregateType())) {
      UUID scheduleId = row.aggregateId();
      var senderIds =
          jdbc.query(
              "SELECT sender_id FROM scheduled_messages WHERE id = ?",
              (rs, i) -> rs.getObject(1, UUID.class),
              scheduleId);
      if (senderIds.isEmpty()) {
        log.warn("Scheduled message {} not found for outbox event {}", scheduleId, row.id());
        return;
      }
      UUID senderId = senderIds.get(0);
      ScheduledResponse scheduledResponse = null;
      try {
        scheduledResponse = json.readValue(row.payloadJson(), ScheduledResponse.class);
      } catch (Exception e) {
        log.debug("Payload not full ScheduledResponse: {}", e.getMessage());
      }

      var scheduleEvent = new ScheduleEvent(row.eventType(), scheduledResponse);
      broker.convertAndSendToUser(senderId.toString(), "/queue/inbox", scheduleEvent);
    } else {
      log.info("Skipping unhandled aggregate type: {}", row.aggregateType());
    }
  }
}
