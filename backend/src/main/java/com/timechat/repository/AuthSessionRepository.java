package com.timechat.repository;

import com.timechat.domain.AuthSession;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.jpa.repository.*;
import org.springframework.data.repository.query.Param;

public interface AuthSessionRepository extends JpaRepository<AuthSession, UUID> {
  boolean existsByIdAndUserIdAndRevokedAtIsNullAndExpiresAtAfter(UUID id, UUID userId, Instant now);

  @Modifying
  @Query(
      "update AuthSession s set s.revokedAt=:revokedAt where s.id=:id and s.user.id=:userId and s.revokedAt is null")
  int revoke(
      @Param("id") UUID id, @Param("userId") UUID userId, @Param("revokedAt") Instant revokedAt);
}
