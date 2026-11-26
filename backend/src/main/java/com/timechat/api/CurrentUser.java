package com.timechat.api;

import com.timechat.security.TimeChatPrincipal;
import java.util.UUID;
import org.springframework.security.core.Authentication;

public final class CurrentUser {
  private CurrentUser() {}

  public static UUID id(Authentication a) {
    return ((TimeChatPrincipal) a.getPrincipal()).userId();
  }
}
