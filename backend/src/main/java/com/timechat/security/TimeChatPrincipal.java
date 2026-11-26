package com.timechat.security;

import java.security.Principal;
import java.util.UUID;

public record TimeChatPrincipal(UUID userId, UUID sessionId, String email) implements Principal {
  @Override
  public String getName() {
    return userId.toString();
  }
}
