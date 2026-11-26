package com.timechat.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.*;

@SpringBootTest(
    properties = {"timechat.scheduler.poll-ms=600000", "timechat.outbox.poll-ms=600000"})
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthorizationIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  record Account(UUID id, Cookie cookie) {}

  Account register(String name, String email) throws Exception {
    var result =
        mvc.perform(
                post("/api/auth/register")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new com.timechat.api.dto.ApiDtos.RegisterRequest(
                                name, email, "Password123!", "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var node = json.readTree(result.getResponse().getContentAsString());
    var setCookie = result.getResponse().getHeader("Set-Cookie");
    var token = setCookie.substring("timechat_access=".length(), setCookie.indexOf(';'));
    return new Account(
        UUID.fromString(node.get("id").asText()), new Cookie("timechat_access", token));
  }

  @Test
  void privateConversationAndScheduleCannotBeAccessedByAnotherUser() throws Exception {
    var alice = register("Alice", "alice@example.test");
    var bob = register("Bob", "bob@example.test");
    var eve = register("Eve", "eve@example.test");
    var create =
        mvc.perform(
                post("/api/conversations")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"participantId\":\"" + bob.id() + "\"}"))
            .andExpect(status().isCreated())
            .andReturn();
    var conversationId =
        json.readTree(create.getResponse().getContentAsString()).get("id").asText();
    mvc.perform(get("/api/conversations/{id}/messages", conversationId).cookie(eve.cookie()))
        .andExpect(status().isNotFound());
    var scheduleBody =
        "{\"conversationId\":\""
            + conversationId
            + "\",\"content\":\"Future hello\",\"scheduledFor\":\""
            + Instant.now().plusSeconds(120)
            + "\",\"timezone\":\"UTC\"}";
    var scheduled =
        mvc.perform(
                post("/api/scheduled-messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(scheduleBody))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.status").value("SCHEDULED"))
            .andReturn();
    var scheduledId =
        json.readTree(scheduled.getResponse().getContentAsString()).get("id").asText();
    mvc.perform(get("/api/scheduled-messages/{id}", scheduledId).cookie(eve.cookie()))
        .andExpect(status().isNotFound());
  }

  @Test
  void loginErrorsDoNotDiscloseAccountExistence() throws Exception {
    register("Known", "known@example.test");
    var unknown =
        mvc.perform(
                post("/api/auth/login")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        "{\"email\":\"unknown@example.test\",\"password\":\"wrong-password\"}"))
            .andExpect(status().isUnauthorized())
            .andReturn()
            .getResponse()
            .getContentAsString();
    var wrong =
        mvc.perform(
                post("/api/auth/login")
                    .with(csrf())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"email\":\"known@example.test\",\"password\":\"wrong-password\"}"))
            .andExpect(status().isUnauthorized())
            .andReturn()
            .getResponse()
            .getContentAsString();
    org.junit.jupiter.api.Assertions.assertEquals(
        json.readTree(unknown).get("message"), json.readTree(wrong).get("message"));
  }
}
