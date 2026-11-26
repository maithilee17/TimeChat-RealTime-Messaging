package com.timechat.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;
import lombok.*;

@Entity
@Table(name = "messages")
@Getter
@Setter
@NoArgsConstructor
public class Message {
  @Id private UUID id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "conversation_id")
  private Conversation conversation;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "sender_id")
  private User sender;

  @Column(nullable = false, length = 4000)
  private String content;

  @Column(name = "sent_at", nullable = false)
  private Instant sentAt;

  @Column(name = "edited_at")
  private Instant editedAt;

  @Column(name = "source_scheduled_message_id", unique = true)
  private UUID sourceScheduledMessageId;

  @PrePersist
  void create() {
    if (id == null) id = UUID.randomUUID();
    if (sentAt == null) sentAt = Instant.now();
  }
}
