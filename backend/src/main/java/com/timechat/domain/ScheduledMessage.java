package com.timechat.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "scheduled_messages")
@Getter
@Setter
@NoArgsConstructor
public class ScheduledMessage {
  @Id private UUID id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "conversation_id")
  private Conversation conversation;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "sender_id")
  private User sender;

  @Column(nullable = false, length = 4000)
  private String content;

  @Column(name = "scheduled_for", nullable = false)
  private Instant scheduledFor;

  @Column(name = "requested_timezone", nullable = false, length = 64)
  private String requestedTimezone;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 20)
  private ScheduledStatus status;

  @Column(nullable = false)
  private int attempts;

  @Column(name = "next_attempt_at")
  private Instant nextAttemptAt;

  @Column(name = "processing_started_at")
  private Instant processingStartedAt;

  @Column(name = "lease_expires_at")
  private Instant leaseExpiresAt;

  @Column(name = "delivered_at")
  private Instant deliveredAt;

  @Column(name = "cancelled_at")
  private Instant cancelledAt;

  @Column(name = "failed_at")
  private Instant failedAt;

  @Column(name = "failure_reason", length = 500)
  private String failureReason;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Version private long version;

  @PrePersist
  void create() {
    var now = Instant.now();
    if (id == null) id = UUID.randomUUID();
    if (status == null) status = ScheduledStatus.SCHEDULED;
    createdAt = updatedAt = now;
  }

  @PreUpdate
  void update() {
    updatedAt = Instant.now();
  }
}
