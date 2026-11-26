package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.repository.MessageRepository;
import com.timechat.service.*;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.*;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/conversations")
public class ConversationController {
  private final ConversationService conversations;
  private final MessageService messages;
  private final MessageRepository messageRepo;
  private final ApiMapper mapper;

  public ConversationController(
      ConversationService c, MessageService m, MessageRepository mr, ApiMapper mapper) {
    this.conversations = c;
    this.messages = m;
    this.messageRepo = mr;
    this.mapper = mapper;
  }

  @GetMapping
  public List<ConversationResponse> list(Authentication a) {
    var me = CurrentUser.id(a);
    return conversations.list(me).stream()
        .map(
            c ->
                mapper.conversation(
                    c,
                    messageRepo.findFirstByConversationIdOrderBySentAtDesc(c.getId()).orElse(null),
                    messageRepo.countUnread(c.getId(), me)))
        .toList();
  }

  @PostMapping
  public ResponseEntity<ConversationResponse> create(
      @Valid @RequestBody CreateConversationRequest r, Authentication a) {
    var me = CurrentUser.id(a);
    var c = conversations.create(me, r.participantId());
    return ResponseEntity.status(201)
        .body(
            mapper.conversation(
                c,
                messageRepo.findFirstByConversationIdOrderBySentAtDesc(c.getId()).orElse(null),
                messageRepo.countUnread(c.getId(), me)));
  }

  @PostMapping("/{id}/read")
  public ResponseEntity<ReadConversationResponse> markRead(
      @PathVariable UUID id,
      @RequestBody(required = false) ReadConversationRequest request,
      Authentication a) {
    var me = CurrentUser.id(a);
    var response = conversations.markRead(id, me, request != null ? request.messageId() : null);
    return ResponseEntity.ok(response);
  }

  @GetMapping("/{id}/messages")
  public PageResponse<MessageResponse> history(
      @PathVariable UUID id,
      @RequestParam(required = false) UUID before,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "50") int size,
      Authentication a) {
    var me = CurrentUser.id(a);
    if (before != null) {
      var older = messages.olderHistory(id, me, before, size);
      var content = older.stream().map(mapper::message).toList();
      long total = messageRepo.countByConversationId(id);
      int totalPages = (int) Math.ceil((double) total / Math.max(1, size));
      return new PageResponse<>(content, 0, size, total, totalPages);
    }
    var p =
        messages.history(
            id, me, PageRequest.of(Math.max(0, page), Math.min(100, Math.max(1, size))));
    return new PageResponse<>(
        p.map(mapper::message).getContent(),
        p.getNumber(),
        p.getSize(),
        p.getTotalElements(),
        p.getTotalPages());
  }

  @PostMapping("/{id}/messages")
  public ResponseEntity<MessageResponse> send(
      @PathVariable UUID id, @Valid @RequestBody SendMessageRequest r, Authentication a) {
    return ResponseEntity.status(201)
        .body(mapper.message(messages.send(id, CurrentUser.id(a), r.content())));
  }
}
