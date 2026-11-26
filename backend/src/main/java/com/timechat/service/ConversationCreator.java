package com.timechat.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.ApiMapper;
import com.timechat.domain.*;
import com.timechat.repository.ConversationRepository;
import com.timechat.repository.OutboxEventRepository;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Component
public class ConversationCreator {
  private final ConversationRepository conversations;
  private final OutboxEventRepository outbox;
  private final ObjectMapper json;
  private final ApiMapper mapper;

  public ConversationCreator(
      ConversationRepository conversations,
      OutboxEventRepository outbox,
      ObjectMapper json,
      ApiMapper mapper) {
    this.conversations = conversations;
    this.outbox = outbox;
    this.json = json;
    this.mapper = mapper;
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  public Conversation createNew(User creator, User participant, UUID u1, UUID u2) {
    var c = new Conversation();
    c.setCreatedBy(creator);
    c.setUser1Id(u1);
    c.setUser2Id(u2);
    c.setPrimary(true);
    c.getMembers().add(creator);
    c.getMembers().add(participant);

    c = conversations.saveAndFlush(c);

    var event = new OutboxEvent();
    event.setAggregateType("CONVERSATION");
    event.setAggregateId(c.getId());
    event.setEventType("CONVERSATION_CREATED");
    try {
      event.setPayloadJson(json.writeValueAsString(mapper.conversation(c, null, 0)));
    } catch (JsonProcessingException e) {
      throw new IllegalStateException(e);
    }
    outbox.save(event);

    return c;
  }
}
