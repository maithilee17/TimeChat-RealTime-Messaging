package com.timechat.api;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.dto.ApiDtos.*;
import jakarta.servlet.http.Cookie;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers(disabledWithoutDocker = true)
@SpringBootTest(properties = {"timechat.workers.enabled=false"})
@AutoConfigureMockMvc
class ConversationIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_conv_test")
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

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  record Account(UUID id, String email, String name, Cookie cookie) {}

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
        new Cookie("timechat_access", token));
  }

  @Test
  void listConversationsReturnsBothParticipants() throws Exception {
    var alice = register("Alice Api", "alice.api" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Api", "bob.api" + UUID.randomUUID() + "@example.test");
    var charlie = register("Charlie Api", "charlie.api" + UUID.randomUUID() + "@example.test");

    // Alice starts a conversation with Bob
    mvc.perform(
            post("/api/conversations")
                .with(csrf())
                .cookie(alice.cookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
        .andExpect(status().isCreated());

    // Charlie starts a conversation with Bob (Alice is not a member)
    mvc.perform(
            post("/api/conversations")
                .with(csrf())
                .cookie(charlie.cookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
        .andExpect(status().isCreated());

    // Alice lists her conversations
    var result =
        mvc.perform(get("/api/conversations").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();

    List<ConversationResponse> conversations =
        json.readValue(
            result.getResponse().getContentAsString(),
            json.getTypeFactory().constructCollectionType(List.class, ConversationResponse.class));

    assertEquals(1, conversations.size(), "Alice should only see conversations she belongs to");
    var conv = conversations.getFirst();
    assertEquals(2, conv.members().size(), "Conversation members must contain both Alice and Bob");

    var memberIds = conv.members().stream().map(UserResponse::id).toList();
    assertTrue(memberIds.contains(alice.id()));
    assertTrue(memberIds.contains(bob.id()));
  }

  @Test
  void duplicateConversationReturnsExistingConversationRegardlessOfOrder() throws Exception {
    var alice = register("Alice Dup", "alice.dup" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Dup", "bob.dup" + UUID.randomUUID() + "@example.test");

    // 1. Alice creates conversation with Bob
    var res1 =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv1 = json.readValue(res1.getResponse().getContentAsString(), ConversationResponse.class);

    // 2. Alice tries to create conversation with Bob again -> returns existing conversation
    var res2 =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv2 = json.readValue(res2.getResponse().getContentAsString(), ConversationResponse.class);
    assertEquals(
        conv1.id(),
        conv2.id(),
        "Repeated creation must return the identical existing conversation");

    // 3. Reverse order: Bob tries to create conversation with Alice -> returns existing
    // conversation
    var res3 =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(bob.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(alice.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv3 = json.readValue(res3.getResponse().getContentAsString(), ConversationResponse.class);
    assertEquals(
        conv1.id(),
        conv3.id(),
        "Reverse participant order must return the identical existing conversation");
  }

  @Test
  void selfConversationCreationIsRejected() throws Exception {
    var alice = register("Alice Self", "alice.self" + UUID.randomUUID() + "@example.test");

    mvc.perform(
            post("/api/conversations")
                .with(csrf())
                .cookie(alice.cookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(new CreateConversationRequest(alice.id()))))
        .andExpect(status().isBadRequest());
  }

  @Test
  void historyQueryDoesNotAdvanceReadStateAndExplicitReadWorks() throws Exception {
    var alice = register("Alice Read", "alice.read" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Read", "bob.read" + UUID.randomUUID() + "@example.test");

    // Create conversation
    var convRes =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv =
        json.readValue(convRes.getResponse().getContentAsString(), ConversationResponse.class);

    // Alice sends message 1
    var msg1Res =
        mvc.perform(
                post("/api/conversations/" + conv.id() + "/messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new SendMessageRequest("First message"))))
            .andExpect(status().isCreated())
            .andReturn();
    var msg1 = json.readValue(msg1Res.getResponse().getContentAsString(), MessageResponse.class);

    // Alice sends message 2
    var msg2Res =
        mvc.perform(
                post("/api/conversations/" + conv.id() + "/messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new SendMessageRequest("Second message"))))
            .andExpect(status().isCreated())
            .andReturn();
    var msg2 = json.readValue(msg2Res.getResponse().getContentAsString(), MessageResponse.class);

    // Bob checks unread count: should be 2
    var listRes1 =
        mvc.perform(get("/api/conversations").cookie(bob.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    List<ConversationResponse> bobsConvs1 =
        json.readValue(
            listRes1.getResponse().getContentAsString(),
            json.getTypeFactory().constructCollectionType(List.class, ConversationResponse.class));
    assertEquals(2, bobsConvs1.getFirst().unreadCount(), "Bob should have 2 unread messages");

    // Bob reads history via GET /api/conversations/{id}/messages
    mvc.perform(get("/api/conversations/" + conv.id() + "/messages").cookie(bob.cookie()))
        .andExpect(status().isOk());

    // Verify history retrieval did NOT mutate read state! Unread count must STILL be 2!
    var listRes2 =
        mvc.perform(get("/api/conversations").cookie(bob.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    List<ConversationResponse> bobsConvs2 =
        json.readValue(
            listRes2.getResponse().getContentAsString(),
            json.getTypeFactory().constructCollectionType(List.class, ConversationResponse.class));
    assertEquals(
        2,
        bobsConvs2.getFirst().unreadCount(),
        "History query must not incorrectly advance read state");

    // Bob calls explicit read endpoint marking message 1 as read
    var readRes1 =
        mvc.perform(
                post("/api/conversations/" + conv.id() + "/read")
                    .with(csrf())
                    .cookie(bob.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new ReadConversationRequest(msg1.id()))))
            .andExpect(status().isOk())
            .andReturn();
    var readObj1 =
        json.readValue(readRes1.getResponse().getContentAsString(), ReadConversationResponse.class);
    assertEquals(
        1,
        readObj1.unreadCount(),
        "Marking message 1 as read should leave 1 unread message (message 2)");

    // Bob marks message 2 as read
    var readRes2 =
        mvc.perform(
                post("/api/conversations/" + conv.id() + "/read")
                    .with(csrf())
                    .cookie(bob.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new ReadConversationRequest(msg2.id()))))
            .andExpect(status().isOk())
            .andReturn();
    var readObj2 =
        json.readValue(readRes2.getResponse().getContentAsString(), ReadConversationResponse.class);
    assertEquals(
        0, readObj2.unreadCount(), "Marking message 2 as read should leave 0 unread messages");

    // Monotonic non-regression: Bob calls read with msg1 again (older watermark)
    var readRes3 =
        mvc.perform(
                post("/api/conversations/" + conv.id() + "/read")
                    .with(csrf())
                    .cookie(bob.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new ReadConversationRequest(msg1.id()))))
            .andExpect(status().isOk())
            .andReturn();
    var readObj3 =
        json.readValue(readRes3.getResponse().getContentAsString(), ReadConversationResponse.class);
    assertEquals(
        0, readObj3.unreadCount(), "Read state must not regress; unread count must stay 0");
  }

  @Test
  void cursorBasedOlderMessagePagination() throws Exception {
    var alice = register("Alice Page", "alice.page" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Page", "bob.page" + UUID.randomUUID() + "@example.test");

    var convRes =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv =
        json.readValue(convRes.getResponse().getContentAsString(), ConversationResponse.class);

    // Send 4 messages
    UUID firstMsgId = null;
    UUID thirdMsgId = null;
    for (int i = 1; i <= 4; i++) {
      var msgRes =
          mvc.perform(
                  post("/api/conversations/" + conv.id() + "/messages")
                      .with(csrf())
                      .cookie(alice.cookie())
                      .contentType(MediaType.APPLICATION_JSON)
                      .content(json.writeValueAsString(new SendMessageRequest("Message " + i))))
              .andExpect(status().isCreated())
              .andReturn();
      var m = json.readValue(msgRes.getResponse().getContentAsString(), MessageResponse.class);
      if (i == 1) firstMsgId = m.id();
      if (i == 3) thirdMsgId = m.id();
    }

    // 1. Fetch newest messages with size=2
    var page1Res =
        mvc.perform(
                get("/api/conversations/" + conv.id() + "/messages?page=0&size=2")
                    .cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var page1 = json.readValue(page1Res.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(2, page1.content().size());

    // 2. Use third message ID as cursor to fetch older messages (should return Message 2 and
    // Message 1)
    var olderRes =
        mvc.perform(
                get("/api/conversations/"
                        + conv.id()
                        + "/messages?before="
                        + thirdMsgId
                        + "&size=2")
                    .cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var olderPage = json.readValue(olderRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(2, olderPage.content().size(), "Cursor pagination should fetch older 2 messages");
  }

  @Test
  void userSearchExcludesSelfDirectlyInSqlAndReturnsAccurateCounts() throws Exception {
    String token = UUID.randomUUID().toString().substring(0, 8);
    var me = register("Searcher " + token, "searcher." + token + "@example.test");
    var other1 = register("Result One " + token, "other1." + token + "@example.test");
    var other2 = register("Result Two " + token, "other2." + token + "@example.test");

    var searchRes =
        mvc.perform(get("/api/users/search?q=" + token).cookie(me.cookie()))
            .andExpect(status().isOk())
            .andReturn();

    var page = json.readValue(searchRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(
        2,
        page.totalElements(),
        "totalElements must accurately reflect results excluding self in SQL");
    assertEquals(1, page.totalPages());
    assertEquals(2, page.content().size());
  }

  @Test
  void nonMemberCannotAccessOrMarkRead() throws Exception {
    var alice = register("Alice Priv", "alice.priv" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Priv", "bob.priv" + UUID.randomUUID() + "@example.test");
    var charlie =
        register("Charlie Intruder", "charlie.intruder" + UUID.randomUUID() + "@example.test");

    var convRes =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new CreateConversationRequest(bob.id()))))
            .andExpect(status().isCreated())
            .andReturn();
    var conv =
        json.readValue(convRes.getResponse().getContentAsString(), ConversationResponse.class);

    // Charlie tries to mark read
    mvc.perform(
            post("/api/conversations/" + conv.id() + "/read").with(csrf()).cookie(charlie.cookie()))
        .andExpect(status().isNotFound());

    // Charlie tries to read messages
    mvc.perform(get("/api/conversations/" + conv.id() + "/messages").cookie(charlie.cookie()))
        .andExpect(status().isNotFound());
  }

  @Test
  void concurrentConversationCreationResolvesToSingleConversation() throws Exception {
    var alice = register("Alice Concurr", "alice.conc" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Concurr", "bob.conc" + UUID.randomUUID() + "@example.test");

    int threadCount = 2;
    var startGate = new java.util.concurrent.CountDownLatch(1);
    var endGate = new java.util.concurrent.CountDownLatch(threadCount);
    var responses =
        new java.util.concurrent.ConcurrentLinkedQueue<
            org.springframework.test.web.servlet.MvcResult>();
    var errors = new java.util.concurrent.ConcurrentLinkedQueue<Throwable>();

    var executor = java.util.concurrent.Executors.newFixedThreadPool(threadCount);
    executor.submit(
        () -> {
          try {
            startGate.await();
            var res =
                mvc.perform(
                        post("/api/conversations")
                            .with(csrf())
                            .cookie(alice.cookie())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(
                                json.writeValueAsString(new CreateConversationRequest(bob.id()))))
                    .andReturn();
            responses.add(res);
          } catch (Throwable t) {
            errors.add(t);
          } finally {
            endGate.countDown();
          }
        });

    executor.submit(
        () -> {
          try {
            startGate.await();
            var res =
                mvc.perform(
                        post("/api/conversations")
                            .with(csrf())
                            .cookie(bob.cookie())
                            .contentType(MediaType.APPLICATION_JSON)
                            .content(
                                json.writeValueAsString(new CreateConversationRequest(alice.id()))))
                    .andReturn();
            responses.add(res);
          } catch (Throwable t) {
            errors.add(t);
          } finally {
            endGate.countDown();
          }
        });

    startGate.countDown();
    assertTrue(endGate.await(15, java.util.concurrent.TimeUnit.SECONDS));
    executor.shutdown();

    assertTrue(errors.isEmpty(), "No unhandled exceptions: " + errors);
    assertEquals(2, responses.size());
    for (var res : responses) {
      assertEquals(
          201,
          res.getResponse().getStatus(),
          "Response status should be 201 Created: " + res.getResponse().getContentAsString());
    }
    var list =
        responses.stream()
            .map(
                r -> {
                  try {
                    return json.readValue(
                            r.getResponse().getContentAsString(), ConversationResponse.class)
                        .id();
                  } catch (Exception e) {
                    throw new RuntimeException(e);
                  }
                })
            .toList();
    assertEquals(
        list.get(0), list.get(1), "Both concurrent calls must return the same conversation ID");
  }
}
