package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.domain.*;
import java.util.*;
import org.springframework.stereotype.Component;

@Component
public class ApiMapper {
  public UserResponse user(User u) {
    return new UserResponse(u.getId(), u.getEmail(), u.getDisplayName(), u.getTimezone());
  }

  public MessageResponse message(Message m) {
    return new MessageResponse(
        m.getId(),
        m.getConversation().getId(),
        user(m.getSender()),
        m.getContent(),
        m.getSentAt(),
        m.getSourceScheduledMessageId());
  }

  public ConversationResponse conversation(Conversation c, Message last, long unread) {
    return new ConversationResponse(
        c.getId(),
        c.getMembers().stream().map(this::user).toList(),
        c.getCreatedAt(),
        c.getUpdatedAt(),
        last == null ? null : last.getContent(),
        last == null ? null : last.getSentAt(),
        unread);
  }

  public ScheduledResponse scheduled(ScheduledMessage s, UUID viewer) {
    var recipient =
        s.getConversation().getMembers().stream()
            .filter(u -> !u.getId().equals(viewer))
            .findFirst()
            .orElse(s.getSender());
    String failure = sanitizeFailureReason(s.getFailureReason());
    return new ScheduledResponse(
        s.getId(),
        s.getConversation().getId(),
        user(recipient),
        s.getContent(),
        s.getScheduledFor(),
        s.getRequestedTimezone(),
        s.getStatus(),
        s.getAttempts(),
        s.getNextAttemptAt(),
        s.getDeliveredAt(),
        s.getCancelledAt(),
        s.getFailedAt(),
        failure,
        s.getCreatedAt(),
        s.getUpdatedAt());
  }

  public static String sanitizeFailureReason(String raw) {
    if (raw == null || raw.isBlank()) return null;
    if (raw.contains("Timeout") || raw.contains("timed out")) {
      return "Delivery timed out. Please retry when connection is restored.";
    }
    if (raw.contains("NotFound") || raw.contains("not found")) {
      return "Recipient or conversation is no longer accessible.";
    }
    if (raw.contains("Stale lease") || raw.contains("conflict")) {
      return "Delivery conflict occurred during processing. Please retry.";
    }
    int colonIdx = raw.indexOf(':');
    if (colonIdx > 0 && colonIdx < 40 && raw.substring(0, colonIdx).matches("^[a-zA-Z0-9_.]+$")) {
      String clean = raw.substring(colonIdx + 1).trim();
      return clean.isEmpty() ? raw : clean;
    }
    return raw;
  }
}
