package com.timechat.api.dto;

import com.timechat.domain.ScheduledStatus;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;

public final class ApiDtos {
  private ApiDtos() {}

  public record RegisterRequest(
      @NotBlank @Size(max = 80) String displayName,
      @NotBlank @Email @Size(max = 320) String email,
      @NotBlank @Size(min = 8, max = 128) String password,
      @Size(max = 64) String timezone) {}

  public record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {}

  public record UserResponse(UUID id, String email, String displayName, String timezone) {}

  public record CreateConversationRequest(@NotNull UUID participantId) {}

  public record ConversationResponse(
      UUID id,
      List<UserResponse> members,
      Instant createdAt,
      Instant updatedAt,
      String lastMessage,
      Instant lastMessageAt,
      long unreadCount) {}

  public record SendMessageRequest(@NotBlank @Size(max = 4000) String content) {}

  public record MessageResponse(
      UUID id,
      UUID conversationId,
      UserResponse sender,
      String content,
      Instant sentAt,
      UUID sourceScheduledMessageId) {}

  public record ReadConversationRequest(UUID messageId) {}

  public record ReadConversationResponse(UUID conversationId, Instant readAt, long unreadCount) {}

  public record InboxEvent(
      String type,
      UUID conversationId,
      MessageResponse message,
      Instant sentAt,
      long unreadCount) {}

  public record InboxReadEvent(
      String type, UUID conversationId, long unreadCount, Instant readAt) {}

  public record InboxConversationEvent(String type, ConversationResponse conversation) {}

  public record ScheduleRequest(
      @NotNull UUID conversationId,
      @NotBlank @Size(max = 4000) String content,
      @NotNull Instant scheduledFor,
      @NotBlank @Size(max = 64) String timezone) {}

  public record UpdateScheduleRequest(
      @NotBlank @Size(max = 4000) String content,
      @NotNull Instant scheduledFor,
      @NotBlank @Size(max = 64) String timezone) {}

  public record RetryScheduleRequest(Instant scheduledFor, @Size(max = 64) String timezone) {}

  public record ScheduleSummaryResponse(
      long scheduled, long processing, long sent, long failed, long cancelled, long total) {}

  public record ScheduleEvent(String type, ScheduledResponse schedule) {}

  public record ScheduledResponse(
      UUID id,
      UUID conversationId,
      UserResponse recipient,
      String content,
      Instant scheduledFor,
      String timezone,
      ScheduledStatus status,
      int attempts,
      Instant nextAttemptAt,
      Instant deliveredAt,
      Instant cancelledAt,
      Instant failedAt,
      String failureReason,
      Instant createdAt,
      Instant updatedAt) {}

  public record PageResponse<T>(
      List<T> content, int page, int size, long totalElements, int totalPages) {}
}
