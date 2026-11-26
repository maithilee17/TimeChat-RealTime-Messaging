package com.timechat.service;

import static org.springframework.http.HttpStatus.*;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.domain.User;
import com.timechat.repository.UserRepository;
import java.time.ZoneId;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class AuthService {
  private final UserRepository users;
  private final PasswordEncoder encoder;

  public AuthService(UserRepository users, PasswordEncoder encoder) {
    this.users = users;
    this.encoder = encoder;
  }

  @Transactional
  public User register(RegisterRequest r) {
    var email = r.email().trim().toLowerCase();
    if (users.existsByEmailIgnoreCase(email))
      throw new ResponseStatusException(CONFLICT, "Unable to create account with those details");
    var tz = r.timezone() == null || r.timezone().isBlank() ? "UTC" : r.timezone();
    try {
      ZoneId.of(tz);
    } catch (Exception e) {
      throw new ResponseStatusException(BAD_REQUEST, "Invalid timezone");
    }
    var u = new User();
    u.setEmail(email);
    u.setDisplayName(r.displayName().trim());
    u.setPasswordHash(encoder.encode(r.password()));
    u.setTimezone(tz);
    return users.save(u);
  }

  public User authenticate(LoginRequest r) {
    var u =
        users
            .findByEmailIgnoreCase(r.email().trim())
            .orElseThrow(
                () -> new ResponseStatusException(UNAUTHORIZED, "Invalid email or password"));
    if (!encoder.matches(r.password(), u.getPasswordHash()))
      throw new ResponseStatusException(UNAUTHORIZED, "Invalid email or password");
    return u;
  }

  public User require(java.util.UUID id) {
    return users
        .findById(id)
        .orElseThrow(() -> new ResponseStatusException(UNAUTHORIZED, "Authentication required"));
  }
}
