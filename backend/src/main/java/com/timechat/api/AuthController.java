package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.security.*;
import com.timechat.service.*;
import jakarta.servlet.http.*;
import jakarta.validation.Valid;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AuthService auth;
  private final AuthSessionService sessions;
  private final JwtService jwt;
  private final ApiMapper mapper;
  private final boolean secure;

  public AuthController(
      AuthService auth,
      AuthSessionService sessions,
      JwtService jwt,
      ApiMapper mapper,
      @Value("${timechat.auth.secure-cookie}") boolean secure) {
    this.auth = auth;
    this.sessions = sessions;
    this.jwt = jwt;
    this.mapper = mapper;
    this.secure = secure;
  }

  @GetMapping("/csrf")
  public Map<String, String> csrf(CsrfToken token) {
    return Map.of("token", token.getToken(), "headerName", token.getHeaderName());
  }

  @PostMapping("/register")
  public ResponseEntity<UserResponse> register(
      @Valid @RequestBody RegisterRequest r, HttpServletRequest request) {
    var u = auth.register(r);
    return authenticated(u, request, HttpStatus.CREATED);
  }

  @PostMapping("/login")
  public ResponseEntity<UserResponse> login(
      @Valid @RequestBody LoginRequest r, HttpServletRequest request) {
    var u = auth.authenticate(r);
    return authenticated(u, request, HttpStatus.OK);
  }

  @PostMapping("/logout")
  public ResponseEntity<Void> logout(Authentication authentication) {
    if (authentication != null && authentication.getPrincipal() instanceof TimeChatPrincipal p)
      sessions.revoke(p.sessionId(), p.userId());
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString())
        .build();
  }

  @GetMapping("/me")
  public UserResponse me(Authentication a) {
    return mapper.user(auth.require(CurrentUser.id(a)));
  }

  private ResponseCookie cookie(String value, Duration age) {
    return ResponseCookie.from("timechat_access", value)
        .httpOnly(true)
        .secure(secure)
        .sameSite("Lax")
        .path("/")
        .maxAge(age)
        .build();
  }

  private ResponseEntity<UserResponse> authenticated(
      com.timechat.domain.User user, HttpServletRequest request, HttpStatus status) {
    var sessionId = sessions.create(user.getId(), jwt.lifetime(), request.getHeader("User-Agent"));
    var token = jwt.issue(user.getId(), sessionId, user.getEmail());
    return ResponseEntity.status(status)
        .header(HttpHeaders.SET_COOKIE, cookie(token, jwt.lifetime()).toString())
        .body(mapper.user(user));
  }
}
