package com.timechat.repository;

import com.timechat.domain.*;
import java.time.Instant;
import java.util.*;
import org.springframework.data.domain.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface ScheduledMessageRepository extends JpaRepository<ScheduledMessage, UUID> {
  @EntityGraph(attributePaths = {"sender", "conversation", "conversation.members"})
  Page<ScheduledMessage> findBySenderId(UUID senderId, Pageable pageable);

  @EntityGraph(attributePaths = {"sender", "conversation", "conversation.members"})
  Optional<ScheduledMessage> findByIdAndSenderId(UUID id, UUID senderId);

  @EntityGraph(attributePaths = {"sender", "conversation", "conversation.members"})
  @Query("SELECT s FROM ScheduledMessage s WHERE s.id = :id")
  Optional<ScheduledMessage> findWithMembersById(@Param("id") UUID id);

  @EntityGraph(attributePaths = {"sender", "conversation", "conversation.members"})
  @Query(
      value =
          """
        SELECT s FROM ScheduledMessage s
        WHERE s.sender.id = :senderId
          AND (:status IS NULL OR s.status = :status)
          AND (
            :query IS NULL OR :query = ''
            OR LOWER(s.content) LIKE LOWER(CONCAT('%', :query, '%'))
            OR EXISTS (
                SELECT 1 FROM s.conversation.members m
                WHERE m.id != :senderId AND LOWER(m.displayName) LIKE LOWER(CONCAT('%', :query, '%'))
            )
          )
        """,
      countQuery =
          """
        SELECT count(s) FROM ScheduledMessage s
        WHERE s.sender.id = :senderId
          AND (:status IS NULL OR s.status = :status)
          AND (
            :query IS NULL OR :query = ''
            OR LOWER(s.content) LIKE LOWER(CONCAT('%', :query, '%'))
            OR EXISTS (
                SELECT 1 FROM s.conversation.members m
                WHERE m.id != :senderId AND LOWER(m.displayName) LIKE LOWER(CONCAT('%', :query, '%'))
            )
          )
        """)
  Page<ScheduledMessage> searchScheduledMessages(
      @Param("senderId") UUID senderId,
      @Param("status") ScheduledStatus status,
      @Param("query") String query,
      Pageable pageable);

  @Query(
      "SELECT s.status, count(s) FROM ScheduledMessage s WHERE s.sender.id = :senderId GROUP BY s.status")
  List<Object[]> countByStatusForSender(@Param("senderId") UUID senderId);

  @Modifying(clearAutomatically = true)
  @Query(
      value =
          "UPDATE scheduled_messages SET content=:content, scheduled_for=:scheduledFor, next_attempt_at=:scheduledFor, requested_timezone=:timezone, updated_at=CURRENT_TIMESTAMP WHERE id=:id AND sender_id=:senderId AND status='SCHEDULED'",
      nativeQuery = true)
  int updateIfScheduled(
      @Param("id") UUID id,
      @Param("senderId") UUID senderId,
      @Param("content") String content,
      @Param("scheduledFor") Instant scheduledFor,
      @Param("timezone") String timezone);

  @Modifying(clearAutomatically = true)
  @Query(
      value =
          "UPDATE scheduled_messages SET status='CANCELLED', cancelled_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE id=:id AND sender_id=:senderId AND status='SCHEDULED'",
      nativeQuery = true)
  int cancelIfScheduled(@Param("id") UUID id, @Param("senderId") UUID senderId);

  @Modifying(clearAutomatically = true)
  @Query(
      value =
          "UPDATE scheduled_messages SET status='SCHEDULED', scheduled_for=:scheduledFor, next_attempt_at=:scheduledFor, requested_timezone=:timezone, attempts=0, failed_at=NULL, failure_reason=NULL, processing_started_at=NULL, lease_expires_at=NULL, updated_at=CURRENT_TIMESTAMP WHERE id=:id AND sender_id=:senderId AND status='FAILED'",
      nativeQuery = true)
  int retryIfFailed(
      @Param("id") UUID id,
      @Param("senderId") UUID senderId,
      @Param("scheduledFor") Instant scheduledFor,
      @Param("timezone") String timezone);

  @Modifying(clearAutomatically = true)
  @Query(
      "UPDATE ScheduledMessage s SET s.status=com.timechat.domain.ScheduledStatus.SENT, s.deliveredAt=:now, s.leaseExpiresAt=null, s.processingStartedAt=null, s.failureReason=null, s.updatedAt=:now WHERE s.id=:id AND s.status=com.timechat.domain.ScheduledStatus.PROCESSING AND s.leaseExpiresAt=:expectedLease")
  int markSentIfProcessing(
      @Param("id") UUID id,
      @Param("expectedLease") Instant expectedLease,
      @Param("now") Instant now);

  @Modifying(clearAutomatically = true)
  @Query(
      "UPDATE ScheduledMessage s SET s.status=com.timechat.domain.ScheduledStatus.SENT, s.deliveredAt=:now, s.leaseExpiresAt=null, s.processingStartedAt=null, s.failureReason=null, s.updatedAt=:now WHERE s.id=:id AND s.status=com.timechat.domain.ScheduledStatus.PROCESSING AND (s.leaseExpiresAt IS NULL OR s.leaseExpiresAt >= :now)")
  int markSentIfProcessing(@Param("id") UUID id, @Param("now") Instant now);
}
