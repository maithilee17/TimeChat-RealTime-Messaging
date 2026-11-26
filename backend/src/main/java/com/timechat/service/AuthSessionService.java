package com.timechat.service;

import com.timechat.domain.AuthSession;
import com.timechat.repository.*;
import java.time.*;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthSessionService {
  private final AuthSessionRepository sessions;
  private final UserRepository users;

  public AuthSessionService(AuthSessionRepository sessions, UserRepository users) {
    this.sessions = sessions;
    this.users = users;
  }

  @Transactional
  public UUID create(UUID userId, Duration lifetime, String userAgent) {
    var now = Instant.now();
    var session = new AuthSession();
    session.setId(UUID.randomUUID());
    session.setUser(users.getReferenceById(userId));
    session.setCreatedAt(now);
    session.setExpiresAt(now.plus(lifetime));
    session.setUserAgent(truncate(userAgent));
    return sessions.save(session).getId();
  }

  @Transactional(readOnly = true)
  public boolean isActive(UUID sessionId, UUID userId) {
    return sessions.existsByIdAndUserIdAndRevokedAtIsNullAndExpiresAtAfter(
        sessionId, userId, Instant.now());
  }

  @Transactional
  public void revoke(UUID sessionId, UUID userId) {
    sessions.revoke(sessionId, userId, Instant.now());
  }

  private String truncate(String value) {
    if (value == null || value.isBlank()) return null;
    return value.substring(0, Math.min(300, value.length()));
  }
}
