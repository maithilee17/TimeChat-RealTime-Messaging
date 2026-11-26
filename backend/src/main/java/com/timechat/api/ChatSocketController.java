package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.config.WebSocketConfig;
import com.timechat.service.*;
import jakarta.validation.Valid;
import java.security.Principal;
import java.time.Instant;
import java.util.*;
import org.springframework.messaging.handler.annotation.*;
import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Controller;

@Controller
public class ChatSocketController {
  private final MessageService messages;
  private final ConversationService conversations;
  private final ApiMapper mapper;
  private final SimpMessagingTemplate broker;

  public ChatSocketController(
      MessageService m, ConversationService c, ApiMapper mapper, SimpMessagingTemplate b) {
    messages = m;
    conversations = c;
    this.mapper = mapper;
    broker = b;
  }

  @MessageMapping("/conversations/{id}/send")
  public void send(
      @DestinationVariable UUID id, @Valid SendMessageRequest request, Principal principal) {
    var p = WebSocketConfig.extractPrincipal(principal);
    if (p == null) throw new AccessDeniedException("Unauthenticated");
    messages.send(id, p.userId(), request.content());
  }

  public record TypingRequest(boolean typing) {}

  public record TypingEvent(UUID userId, boolean typing, Instant at) {}

  @MessageMapping("/conversations/{id}/typing")
  public void typing(@DestinationVariable UUID id, TypingRequest request, Principal principal) {
    var p = WebSocketConfig.extractPrincipal(principal);
    if (p == null) throw new AccessDeniedException("Unauthenticated");
    conversations.requireMember(id, p.userId());
    broker.convertAndSend(
        "/topic/conversations/" + id + "/typing",
        new TypingEvent(p.userId(), request.typing(), Instant.now()));
  }
}
