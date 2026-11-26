package com.timechat.security;

import io.jsonwebtoken.*;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
  private final SecretKey key;
  private final long minutes;

  public JwtService(
      @Value("${timechat.auth.jwt-secret}") String secret,
      @Value("${timechat.auth.access-token-minutes}") long minutes) {
    this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    this.minutes = minutes;
  }

  public Duration lifetime() {
    return Duration.ofMinutes(minutes);
  }

  public String issue(UUID id, UUID sessionId, String email) {
    var now = Instant.now();
    return Jwts.builder()
        .subject(id.toString())
        .claim("sid", sessionId.toString())
        .claim("email", email)
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plus(minutes, ChronoUnit.MINUTES)))
        .signWith(key)
        .compact();
  }

  public TimeChatPrincipal parse(String token) {
    var c = Jwts.parser().verifyWith(key).build().parseSignedClaims(token).getPayload();
    var sessionId = c.get("sid", String.class);
    if (sessionId == null) throw new IllegalArgumentException("Token has no session binding");
    return new TimeChatPrincipal(
        UUID.fromString(c.getSubject()), UUID.fromString(sessionId), c.get("email", String.class));
  }
}
