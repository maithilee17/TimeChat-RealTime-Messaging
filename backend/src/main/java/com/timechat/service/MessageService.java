package com.timechat.service;

import static org.springframework.http.HttpStatus.BAD_REQUEST;
import static org.springframework.http.HttpStatus.NOT_FOUND;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.domain.*;
import com.timechat.repository.*;
import java.util.*;
import org.springframework.data.domain.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class MessageService {
  private final MessageRepository messages;
  private final ConversationRepository conversations;
  private final UserRepository users;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;

  public MessageService(
      MessageRepository m,
      ConversationRepository c,
      UserRepository u,
      OutboxEventRepository o,
      ObjectMapper j,
      ApiMapper mapper) {
    this.messages = m;
    this.conversations = c;
    this.users = u;
    this.outbox = o;
    this.json = j;
    this.mapper = mapper;
  }

  @Transactional(readOnly = true)
  public Page<Message> history(UUID conversation, UUID user, Pageable page) {
    if (!conversations.isMember(conversation, user)) {
      throw new ResponseStatusException(NOT_FOUND, "Conversation not found");
    }
    return messages.findByConversationIdOrderBySentAtDescIdDesc(conversation, page);
  }

  @Transactional(readOnly = true)
  public List<Message> olderHistory(UUID conversation, UUID user, UUID beforeMessageId, int size) {
    if (!conversations.isMember(conversation, user)) {
      throw new ResponseStatusException(NOT_FOUND, "Conversation not found");
    }
    var before =
        messages
            .findById(beforeMessageId)
            .orElseThrow(
                () -> new ResponseStatusException(BAD_REQUEST, "Cursor message not found"));
    if (!before.getConversation().getId().equals(conversation)) {
      throw new ResponseStatusException(
          BAD_REQUEST, "Cursor message does not belong to conversation");
    }
    int pageSize = Math.min(100, Math.max(1, size));
    return messages.findOlderMessages(
        conversation, before.getSentAt(), before.getId(), PageRequest.of(0, pageSize));
  }

  @Transactional
  public Message send(UUID conversationId, UUID senderId, String content) {
    return persist(conversationId, senderId, content, null);
  }

  @Transactional
  public Message persist(UUID conversationId, UUID senderId, String content, UUID scheduledId) {
    if (!conversations.isMember(conversationId, senderId)) {
      throw new ResponseStatusException(NOT_FOUND, "Conversation not found");
    }
    if (scheduledId != null) {
      var existing = messages.findBySourceScheduledMessageId(scheduledId);
      if (existing.isPresent()) return existing.get();
    }
    var c = conversations.findById(conversationId).orElseThrow();
    var sender = users.findById(senderId).orElseThrow();
    var m = new Message();
    m.setConversation(c);
    m.setSender(sender);
    m.setContent(content.trim());
    m.setSourceScheduledMessageId(scheduledId);
    messages.saveAndFlush(m);
    c.touch();

    var event = new OutboxEvent();
    event.setAggregateType("MESSAGE");
    event.setAggregateId(m.getId());
    event.setEventType("MESSAGE_CREATED");
    try {
      event.setPayloadJson(json.writeValueAsString(mapper.message(m)));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
    outbox.save(event);
    return m;
  }
}
