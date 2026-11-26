package com.timechat.api;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.timechat.api.ChatSocketController.TypingEvent;
import com.timechat.api.ChatSocketController.TypingRequest;
import com.timechat.api.dto.ApiDtos.*;
import com.timechat.repository.MessageRepository;
import com.timechat.service.OutboxPublisher;
import jakarta.servlet.http.Cookie;
import java.lang.reflect.Type;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.MediaType;
import org.springframework.messaging.converter.MappingJackson2MessageConverter;
import org.springframework.messaging.simp.stomp.*;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.socket.WebSocketHttpHeaders;
import org.springframework.web.socket.client.standard.StandardWebSocketClient;
import org.springframework.web.socket.messaging.WebSocketStompClient;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = {"timechat.workers.enabled=true", "timechat.outbox.poll-ms=60000"})
@AutoConfigureMockMvc
class WebSocketIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_ws_test")
          .withUsername("timechat")
          .withPassword("timechat");

  @DynamicPropertySource
  static void database(DynamicPropertyRegistry registry) {
    registry.add("spring.datasource.url", postgres::getJdbcUrl);
    registry.add("spring.datasource.username", postgres::getUsername);
    registry.add("spring.datasource.password", postgres::getPassword);
    registry.add("spring.jpa.hibernate.ddl-auto", () -> "validate");
    registry.add("spring.flyway.enabled", () -> "true");
  }

  @LocalServerPort int port;

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired MessageRepository messageRepo;
  @Autowired OutboxPublisher outboxPublisher;

  private WebSocketStompClient stompClient;
  private final List<StompSession> activeSessions = new CopyOnWriteArrayList<>();

  record Account(UUID id, String email, String name, String token, Cookie cookie) {}

  @BeforeEach
  void setupClient() {
    StandardWebSocketClient ws = new StandardWebSocketClient();
    stompClient = new WebSocketStompClient(ws);
    var jackson = new MappingJackson2MessageConverter();
    ObjectMapper mapper = json.copy();
    mapper.registerModule(new JavaTimeModule());
    jackson.setObjectMapper(mapper);
    List<org.springframework.messaging.converter.MessageConverter> converters = new ArrayList<>();
    converters.add(new org.springframework.messaging.converter.StringMessageConverter());
    converters.add(new org.springframework.messaging.converter.ByteArrayMessageConverter());
    converters.add(jackson);
    stompClient.setMessageConverter(
        new org.springframework.messaging.converter.CompositeMessageConverter(converters));
  }

  @AfterEach
  void tearDown() {
    for (var s : activeSessions) {
      try {
        if (s.isConnected()) s.disconnect();
      } catch (Exception ignored) {
      }
    }
    activeSessions.clear();
    if (stompClient != null) {
      stompClient.stop();
    }
  }

  private Account register(String name, String email) throws Exception {
    var result =
        mvc.perform(
                post("/api/auth/register")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new RegisterRequest(name, email, "Password123!", "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var node = json.readTree(result.getResponse().getContentAsString());
    var setCookie = result.getResponse().getHeader("Set-Cookie");
    var token = setCookie.substring("timechat_access=".length(), setCookie.indexOf(';'));
    return new Account(
        UUID.fromString(node.get("id").asText()),
        email,
        name,
        token,
        new Cookie("timechat_access", token));
  }

  private ConversationResponse createConversation(Account a, Account b) throws Exception {
    var res =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(a.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(b.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    return json.readValue(res.getResponse().getContentAsString(), ConversationResponse.class);
  }

  private StompSession connect(Account account, StompSessionHandler handler) throws Exception {
    WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
    if (account != null) {
      headers.add("Cookie", "timechat_access=" + account.token());
    }
    StompHeaders stompHeaders = new StompHeaders();
    String url = "ws://localhost:" + port + "/ws";
    StompSession session =
        stompClient.connectAsync(url, headers, stompHeaders, handler).get(10, TimeUnit.SECONDS);
    activeSessions.add(session);
    return session;
  }

  @Test
  void connect_withValidToken_succeeds() throws Exception {
    var alice = register("Alice WS1", "alice.ws1." + UUID.randomUUID() + "@example.test");
    var handler = new StompSessionHandlerAdapter() {};
    StompSession session = connect(alice, handler);
    assertNotNull(session);
    assertTrue(session.isConnected());
  }

  @Test
  void connect_withoutToken_fails() {
    var handler = new StompSessionHandlerAdapter() {};
    WebSocketHttpHeaders headers = new WebSocketHttpHeaders();
    StompHeaders stompHeaders = new StompHeaders();
    String url = "ws://localhost:" + port + "/ws";
    assertThrows(
        Exception.class,
        () ->
            stompClient.connectAsync(url, headers, stompHeaders, handler).get(5, TimeUnit.SECONDS));
  }

  @Test
  void subscribe_toAuthorizedConversation_succeeds() throws Exception {
    var alice = register("Alice WS2", "alice.ws2." + UUID.randomUUID() + "@example.test");
    var bob = register("Bob WS2", "bob.ws2." + UUID.randomUUID() + "@example.test");
    var conv = createConversation(alice, bob);

    var handler = new StompSessionHandlerAdapter() {};
    StompSession session = connect(alice, handler);

    CompletableFuture<String> messageFuture = new CompletableFuture<>();
    var subscription =
        session.subscribe(
            "/topic/conversations/" + conv.id(),
            new StompFrameHandler() {
              @Override
              public Type getPayloadType(StompHeaders headers) {
                return String.class;
              }

              @Override
              public void handleFrame(StompHeaders headers, Object payload) {
                messageFuture.complete((String) payload);
              }
            });

    assertNotNull(subscription);
    assertNotNull(subscription.getSubscriptionId());
    assertTrue(session.isConnected());
  }

  @Test
  void subscribe_toUnauthorizedConversation_rejected() throws Exception {
    var alice = register("Alice WS3", "alice.ws3." + UUID.randomUUID() + "@example.test");
    var bob = register("Bob WS3", "bob.ws3." + UUID.randomUUID() + "@example.test");
    var eve = register("Eve WS3", "eve.ws3." + UUID.randomUUID() + "@example.test");
    var conv = createConversation(alice, bob);

    CompletableFuture<Throwable> errorFuture = new CompletableFuture<>();
    var handler =
        new StompSessionHandlerAdapter() {
          @Override
          public void handleException(
              StompSession session,
              StompCommand command,
              StompHeaders headers,
              byte[] payload,
              Throwable exception) {
            errorFuture.complete(
                exception != null
                    ? exception
                    : new RuntimeException(payload != null ? new String(payload) : "ERROR"));
          }

          @Override
          public void handleTransportError(StompSession session, Throwable exception) {
            errorFuture.complete(exception);
          }
        };

    StompSession eveSession = connect(eve, handler);
    eveSession.subscribe(
        "/topic/conversations/" + conv.id(),
        new StompFrameHandler() {
          @Override
          public Type getPayloadType(StompHeaders headers) {
            return Object.class;
          }

          @Override
          public void handleFrame(StompHeaders headers, Object payload) {}
        });

    Throwable thrown = assertDoesNotThrow(() -> errorFuture.get(5, TimeUnit.SECONDS));
    assertNotNull(thrown);
  }

  @Test
  void typingIndicator_deliversToConversationSubscribers() throws Exception {
    var alice = register("Alice WS4", "alice.ws4." + UUID.randomUUID() + "@example.test");
    var bob = register("Bob WS4", "bob.ws4." + UUID.randomUUID() + "@example.test");
    var conv = createConversation(alice, bob);

    CompletableFuture<TypingEvent> typingFuture = new CompletableFuture<>();
    StompSession bobSession = connect(bob, new StompSessionHandlerAdapter() {});
    bobSession.subscribe(
        "/topic/conversations/" + conv.id() + "/typing",
        new StompFrameHandler() {
          @Override
          public Type getPayloadType(StompHeaders headers) {
            return TypingEvent.class;
          }

          @Override
          public void handleFrame(StompHeaders headers, Object payload) {
            typingFuture.complete((TypingEvent) payload);
          }
        });

    // Give subscription a moment to establish
    Thread.sleep(300);

    StompSession aliceSession = connect(alice, new StompSessionHandlerAdapter() {});
    aliceSession.send("/app/conversations/" + conv.id() + "/typing", new TypingRequest(true));

    TypingEvent received = typingFuture.get(5, TimeUnit.SECONDS);
    assertNotNull(received);
    assertEquals(alice.id(), received.userId());
    assertTrue(received.typing());
  }

  @Test
  void sendMessage_viaSocket_persistsAndOutboxPublishesToTopicAndInbox() throws Exception {
    var alice = register("Alice WS5", "alice.ws5." + UUID.randomUUID() + "@example.test");
    var bob = register("Bob WS5", "bob.ws5." + UUID.randomUUID() + "@example.test");
    var conv = createConversation(alice, bob);

    // Flush outbox events generated by conversation creation
    outboxPublisher.publish();

    CompletableFuture<MessageResponse> topicFuture = new CompletableFuture<>();
    CompletableFuture<InboxEvent> inboxFuture = new CompletableFuture<>();

    StompSession bobSession = connect(bob, new StompSessionHandlerAdapter() {});
    bobSession.subscribe(
        "/topic/conversations/" + conv.id(),
        new StompFrameHandler() {
          @Override
          public Type getPayloadType(StompHeaders headers) {
            return String.class;
          }

          @Override
          public void handleFrame(StompHeaders headers, Object payload) {
            try {
              topicFuture.complete(json.readValue((String) payload, MessageResponse.class));
            } catch (Exception e) {
              topicFuture.completeExceptionally(e);
            }
          }
        });

    bobSession.subscribe(
        "/user/queue/inbox",
        new StompFrameHandler() {
          @Override
          public Type getPayloadType(StompHeaders headers) {
            return InboxEvent.class;
          }

          @Override
          public void handleFrame(StompHeaders headers, Object payload) {
            if (payload instanceof InboxEvent ie && "INBOX_MESSAGE".equals(ie.type())) {
              inboxFuture.complete(ie);
            }
          }
        });

    // Give subscriptions a moment to establish
    Thread.sleep(400);

    StompSession aliceSession = connect(alice, new StompSessionHandlerAdapter() {});
    aliceSession.send(
        "/app/conversations/" + conv.id() + "/send",
        new SendMessageRequest("Hello Bob from STOMP!"));

    // Wait a moment for DB transaction, then flush outbox
    Thread.sleep(500);
    outboxPublisher.publish();

    MessageResponse receivedTopic = topicFuture.get(5, TimeUnit.SECONDS);
    assertNotNull(receivedTopic);
    assertEquals("Hello Bob from STOMP!", receivedTopic.content());
    assertEquals(alice.id(), receivedTopic.sender().id());

    InboxEvent receivedInbox = inboxFuture.get(5, TimeUnit.SECONDS);
    assertNotNull(receivedInbox);
    assertEquals("INBOX_MESSAGE", receivedInbox.type());
    assertEquals(conv.id(), receivedInbox.conversationId());
    assertEquals("Hello Bob from STOMP!", receivedInbox.message().content());
  }
}
