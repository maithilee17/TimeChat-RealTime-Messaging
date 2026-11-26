package com.timechat.repository;

import com.timechat.domain.Conversation;
import java.util.*;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface ConversationRepository extends JpaRepository<Conversation, UUID> {
  @Query(
      "select distinct c from Conversation c join fetch c.members where c.id in (select c2.id from Conversation c2 join c2.members m where m.id = :userId) order by c.updatedAt desc")
  List<Conversation> findAllForUser(@Param("userId") UUID userId);

  @Query(
      "select count(c)>0 from Conversation c join c.members m where c.id=:conversationId and m.id=:userId")
  boolean isMember(@Param("conversationId") UUID conversationId, @Param("userId") UUID userId);

  @Query("select distinct c from Conversation c join fetch c.members where c.id=:id")
  Optional<Conversation> findWithMembers(@Param("id") UUID id);

  @Query(
      "select distinct c from Conversation c join fetch c.members where c.isPrimary = true and c.user1Id = :u1 and c.user2Id = :u2")
  Optional<Conversation> findPrimaryPair(@Param("u1") UUID u1, @Param("u2") UUID u2);

  @Query(
      "select distinct c from Conversation c join fetch c.members where c.id in (select c2.id from Conversation c2 join c2.members m1 join c2.members m2 where m1.id = :u1 and m2.id = :u2) and size(c.members) = 2 order by c.createdAt asc")
  List<Conversation> findExistingBetweenUsers(@Param("u1") UUID u1, @Param("u2") UUID u2);
}
