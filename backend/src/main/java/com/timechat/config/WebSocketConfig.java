package com.timechat.config;

import com.timechat.repository.ConversationRepository;
import com.timechat.security.TimeChatPrincipal;
import java.security.Principal;
import java.util.*;
import java.util.regex.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.server.ServerHttpRequest;
import org.springframework.messaging.*;
import org.springframework.messaging.simp.config.*;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.Authentication;
import org.springframework.web.socket.WebSocketHandler;
import org.springframework.web.socket.config.annotation.*;
import org.springframework.web.socket.server.support.DefaultHandshakeHandler;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
  private final ConversationRepository conversations;
  private final String[] origins;
  private static final Pattern TOPIC =
      Pattern.compile("^/topic/conversations/([0-9a-fA-F-]{36})(?:/typing)?$");

  public WebSocketConfig(
      ConversationRepository c, @Value("${timechat.cors.allowed-origins}") String origins) {
    conversations = c;
    this.origins = Arrays.stream(origins.split(",")).map(String::trim).toArray(String[]::new);
  }

  @Override
  public void configureMessageBroker(MessageBrokerRegistry r) {
    r.enableSimpleBroker("/topic", "/queue");
    r.setApplicationDestinationPrefixes("/app");
    r.setUserDestinationPrefix("/user");
  }

  @Override
  public void registerStompEndpoints(StompEndpointRegistry r) {
    r.addEndpoint("/ws")
        .setAllowedOrigins(origins)
        .setHandshakeHandler(
            new DefaultHandshakeHandler() {
              @Override
              protected Principal determineUser(
                  ServerHttpRequest request,
                  WebSocketHandler wsHandler,
                  Map<String, Object> attributes) {
                Principal principal = request.getPrincipal();
                if (principal instanceof Authentication auth
                    && auth.getPrincipal() instanceof TimeChatPrincipal p) {
                  return p;
                }
                return principal;
              }
            });
  }

  @Override
  public void configureClientInboundChannel(ChannelRegistration registration) {
    registration.interceptors(
        new ChannelInterceptor() {
          @Override
          public Message<?> preSend(Message<?> message, MessageChannel channel) {
            var a = org.springframework.messaging.simp.stomp.StompHeaderAccessor.wrap(message);
            if (a.getCommand() == org.springframework.messaging.simp.stomp.StompCommand.SUBSCRIBE) {
              var d = a.getDestination();
              var m = d == null ? null : TOPIC.matcher(d);
              if (m != null && m.matches()) {
                TimeChatPrincipal p = extractPrincipal(a.getUser());
                if (p == null || !conversations.isMember(UUID.fromString(m.group(1)), p.userId())) {
                  throw new AccessDeniedException("Not permitted");
                }
              }
            }
            return message;
          }
        });
  }

  public static TimeChatPrincipal extractPrincipal(Principal principal) {
    if (principal instanceof TimeChatPrincipal p) return p;
    if (principal instanceof Authentication auth
        && auth.getPrincipal() instanceof TimeChatPrincipal p) return p;
    return null;
  }
}
