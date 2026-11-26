package com.timechat.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.*;
import lombok.*;

@Entity
@Table(name = "conversations")
@Getter
@Setter
@NoArgsConstructor
public class Conversation {
  @Id private UUID id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "created_by")
  private User createdBy;

  @ManyToMany(fetch = FetchType.LAZY)
  @JoinTable(
      name = "conversation_members",
      joinColumns = @JoinColumn(name = "conversation_id"),
      inverseJoinColumns = @JoinColumn(name = "user_id"))
  private Set<User> members = new HashSet<>();

  @Column(name = "user1_id")
  private UUID user1Id;

  @Column(name = "user2_id")
  private UUID user2Id;

  @Column(name = "is_primary", nullable = false)
  private boolean isPrimary = true;

  @Column(name = "created_at", nullable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @PrePersist
  void create() {
    var now = Instant.now();
    if (id == null) id = UUID.randomUUID();
    createdAt = updatedAt = now;
  }

  public void touch() {
    updatedAt = Instant.now();
  }
}
