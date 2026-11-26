package com.timechat.repository;

import com.timechat.domain.Message;
import java.time.Instant;
import java.util.*;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface MessageRepository extends JpaRepository<Message, UUID> {
  @EntityGraph(attributePaths = {"sender", "conversation"})
  Page<Message> findByConversationIdOrderBySentAtDescIdDesc(UUID conversationId, Pageable pageable);

  @EntityGraph(attributePaths = {"sender", "conversation"})
  @Query(
      "SELECT m FROM Message m WHERE m.conversation.id = :conversationId AND (m.sentAt < :beforeTime OR (m.sentAt = :beforeTime AND m.id < :beforeId)) ORDER BY m.sentAt DESC, m.id DESC")
  List<Message> findOlderMessages(
      @Param("conversationId") UUID conversationId,
      @Param("beforeTime") Instant beforeTime,
      @Param("beforeId") UUID beforeId,
      Pageable pageable);

  Optional<Message> findBySourceScheduledMessageId(UUID id);

  Optional<Message> findFirstByConversationIdOrderBySentAtDesc(UUID conversationId);

  @Query(
      value =
          "SELECT count(*) FROM messages m JOIN conversation_members cm ON cm.conversation_id=m.conversation_id AND cm.user_id=:userId WHERE m.conversation_id=:conversationId AND m.sender_id<>:userId AND (cm.last_read_at IS NULL OR m.sent_at > cm.last_read_at)",
      nativeQuery = true)
  long countUnread(@Param("conversationId") UUID conversationId, @Param("userId") UUID userId);

  long countByConversationId(UUID conversationId);
}
