package com.timechat.service;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.api.dto.ApiDtos.*;
import com.timechat.domain.*;
import com.timechat.repository.*;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ConversationService {
  private static final Logger log = LoggerFactory.getLogger(ConversationService.class);

  private final ConversationRepository conversations;
  private final UserRepository users;
  private final MessageRepository messageRepo;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;
  private final JdbcTemplate jdbc;
  private final SimpMessagingTemplate broker;
  private final ConversationCreator conversationCreator;

  public ConversationService(
      ConversationRepository c,
      UserRepository u,
      MessageRepository mr,
      OutboxEventRepository o,
      ObjectMapper j,
      ApiMapper mapper,
      JdbcTemplate jdbc,
      SimpMessagingTemplate broker,
      ConversationCreator conversationCreator) {
    this.conversations = c;
    this.users = u;
    this.messageRepo = mr;
    this.outbox = o;
    this.json = j;
    this.mapper = mapper;
    this.jdbc = jdbc;
    this.broker = broker;
    this.conversationCreator = conversationCreator;
  }

  @Transactional(readOnly = true)
  public List<Conversation> list(UUID user) {
    return conversations.findAllForUser(user);
  }

  public Conversation create(UUID creator, UUID participant) {
    if (creator.equals(participant)) {
      throw new ResponseStatusException(BAD_REQUEST, "Choose another user");
    }
    var a = users.findById(creator).orElseThrow();
    var b =
        users
            .findById(participant)
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "User not found"));

    UUID u1 = creator.compareTo(participant) < 0 ? creator : participant;
    UUID u2 = creator.compareTo(participant) < 0 ? participant : creator;

    var existingPair = conversations.findPrimaryPair(u1, u2);
    if (existingPair.isPresent()) {
      return existingPair.get();
    }

    var existingHistorical = conversations.findExistingBetweenUsers(u1, u2);
    if (!existingHistorical.isEmpty()) {
      return existingHistorical.get(0);
    }

    try {
      return conversationCreator.createNew(a, b, u1, u2);
    } catch (DataIntegrityViolationException ex) {
      log.info("Concurrent conversation creation between {} and {}, retrieving existing", u1, u2);
      return conversations
          .findPrimaryPair(u1, u2)
          .or(() -> conversations.findExistingBetweenUsers(u1, u2).stream().findFirst())
          .orElseThrow(() -> ex);
    }
  }

  @Transactional
  public ReadConversationResponse markRead(UUID conversationId, UUID userId, UUID messageId) {
    requireMember(conversationId, userId);
    Instant watermark;
    if (messageId != null) {
      var m =
          messageRepo
              .findById(messageId)
              .orElseThrow(() -> new ResponseStatusException(BAD_REQUEST, "Message not found"));
      if (!m.getConversation().getId().equals(conversationId)) {
        throw new ResponseStatusException(BAD_REQUEST, "Message does not belong to conversation");
      }
      watermark = m.getSentAt();
    } else {
      watermark = Instant.now();
    }

    String sql =
        """
            UPDATE conversation_members
            SET last_read_at = CASE
                WHEN last_read_at IS NULL THEN ?
                WHEN ? > last_read_at THEN ?
                ELSE last_read_at
            END
            WHERE conversation_id = ? AND user_id = ?
            """;
    var ts = Timestamp.from(watermark);
    jdbc.update(sql, ts, ts, ts, conversationId, userId);

    long unread = messageRepo.countUnread(conversationId, userId);

    try {
      broker.convertAndSendToUser(
          userId.toString(),
          "/queue/inbox",
          new InboxReadEvent("INBOX_CONVERSATION_READ", conversationId, unread, watermark));
    } catch (Exception e) {
      log.warn("Failed to publish read event to user destination {}: {}", userId, e.getMessage());
    }

    return new ReadConversationResponse(conversationId, watermark, unread);
  }

  public void requireMember(UUID conversation, UUID user) {
    if (!conversations.isMember(conversation, user)) {
      throw new ResponseStatusException(NOT_FOUND, "Conversation not found");
    }
  }

  public Conversation requireWithMembers(UUID id, UUID user) {
    var c =
        conversations
            .findWithMembers(id)
            .orElseThrow(() -> new ResponseStatusException(NOT_FOUND, "Conversation not found"));
    if (c.getMembers().stream().noneMatch(m -> m.getId().equals(user))) {
      throw new ResponseStatusException(NOT_FOUND, "Conversation not found");
    }
    return c;
  }
}
