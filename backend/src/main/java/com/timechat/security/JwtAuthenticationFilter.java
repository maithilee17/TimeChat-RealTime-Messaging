package com.timechat.security;

import com.timechat.service.AuthSessionService;
import io.jsonwebtoken.JwtException;
import jakarta.servlet.*;
import jakarta.servlet.http.*;
import java.io.IOException;
import java.util.*;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

@Component
public class JwtAuthenticationFilter extends OncePerRequestFilter {
  private final JwtService jwt;
  private final AuthSessionService sessions;

  public JwtAuthenticationFilter(JwtService jwt, AuthSessionService sessions) {
    this.jwt = jwt;
    this.sessions = sessions;
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest req, HttpServletResponse res, FilterChain chain)
      throws ServletException, IOException {
    if (SecurityContextHolder.getContext().getAuthentication() == null) {
      String token = null;
      if (req.getCookies() != null)
        token =
            Arrays.stream(req.getCookies())
                .filter(c -> c.getName().equals("timechat_access"))
                .map(Cookie::getValue)
                .findFirst()
                .orElse(null);
      var header = req.getHeader("Authorization");
      if (token == null && header != null && header.startsWith("Bearer "))
        token = header.substring(7);
      if (token != null)
        try {
          var p = jwt.parse(token);
          if (sessions.isActive(p.sessionId(), p.userId())) {
            var a = new UsernamePasswordAuthenticationToken(p, null, List.of());
            SecurityContextHolder.getContext().setAuthentication(a);
          }
        } catch (JwtException | IllegalArgumentException ignored) {
        }
    }
    chain.doFilter(req, res);
  }
}
