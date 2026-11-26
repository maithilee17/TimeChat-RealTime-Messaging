package com.timechat.api;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.timechat.api.dto.ApiDtos.*;
import com.timechat.domain.ScheduledStatus;
import com.timechat.repository.ScheduledMessageRepository;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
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
class ScheduledMessageIntegrationTest {

  @Container
  static final PostgreSQLContainer<?> postgres =
      new PostgreSQLContainer<>("postgres:17-alpine")
          .withDatabaseName("timechat_sched_test")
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
  @Autowired ScheduledMessageRepository scheduledRepo;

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

  @Test
  void searchPaginationAndFilteringEnforceOwnership() throws Exception {
    var alice = register("Alice Sched", "alice.sched" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Sched", "bob.sched" + UUID.randomUUID() + "@example.test");
    var charlie = register("Charlie Sched", "charlie.sched" + UUID.randomUUID() + "@example.test");

    var convAB = createConversation(alice, bob);
    var convAC = createConversation(alice, charlie);

    // Alice schedules 3 messages
    Instant future1 = Instant.now().plusSeconds(3600);
    Instant future2 = Instant.now().plusSeconds(7200);
    Instant future3 = Instant.now().plusSeconds(10800);

    var s1Res =
        mvc.perform(
                post("/api/scheduled-messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new ScheduleRequest(
                                convAB.id(), "Meeting reminder with Bob", future1, "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var s1 = json.readValue(s1Res.getResponse().getContentAsString(), ScheduledResponse.class);

    var s2Res =
        mvc.perform(
                post("/api/scheduled-messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new ScheduleRequest(
                                convAB.id(), "Project update for Bob", future2, "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var s2 = json.readValue(s2Res.getResponse().getContentAsString(), ScheduledResponse.class);

    var s3Res =
        mvc.perform(
                post("/api/scheduled-messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new ScheduleRequest(
                                convAC.id(), "Invoice for Charlie", future3, "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var s3 = json.readValue(s3Res.getResponse().getContentAsString(), ScheduledResponse.class);

    // Bob schedules 1 message
    mvc.perform(
            post("/api/scheduled-messages")
                .with(csrf())
                .cookie(bob.cookie())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    json.writeValueAsString(
                        new ScheduleRequest(
                            convAB.id(), "Bob's private schedule", future1, "UTC"))))
        .andExpect(status().isCreated());

    // 1. Strict ownership: Alice lists schedules -> sees only her 3 schedules
    var listRes =
        mvc.perform(get("/api/scheduled-messages").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var page = json.readValue(listRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(3, page.totalElements());
    assertEquals(3, page.content().size());

    // Bob lists schedules -> sees only his 1 schedule
    var bobListRes =
        mvc.perform(get("/api/scheduled-messages").cookie(bob.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var bobPage = json.readValue(bobListRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(1, bobPage.totalElements());

    // 2. Search query filter: search "Invoice"
    var searchRes =
        mvc.perform(get("/api/scheduled-messages?q=Invoice").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var searchPage =
        json.readValue(searchRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(1, searchPage.totalElements());

    // Search by recipient display name: "Charlie"
    var searchRecipientRes =
        mvc.perform(get("/api/scheduled-messages?q=Charlie").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var searchRecipientPage =
        json.readValue(searchRecipientRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(1, searchRecipientPage.totalElements());

    // 3. Status filter: SCHEDULED -> 3, FAILED -> 0
    var statusSchedRes =
        mvc.perform(get("/api/scheduled-messages?status=SCHEDULED").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var schedPage =
        json.readValue(statusSchedRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(3, schedPage.totalElements());

    var statusFailedRes =
        mvc.perform(get("/api/scheduled-messages?status=FAILED").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var failedPage =
        json.readValue(statusFailedRes.getResponse().getContentAsString(), PageResponse.class);
    assertEquals(0, failedPage.totalElements());

    // 4. Summary counts
    var summaryRes =
        mvc.perform(get("/api/scheduled-messages/summary").cookie(alice.cookie()))
            .andExpect(status().isOk())
            .andReturn();
    var summary =
        json.readValue(
            summaryRes.getResponse().getContentAsString(), ScheduleSummaryResponse.class);
    assertEquals(3, summary.scheduled());
    assertEquals(0, summary.failed());
    assertEquals(3, summary.total());
  }

  @Test
  void failedMessageManualRetryResetsStateAndRejectsNonFailed() throws Exception {
    var alice = register("Alice Retry", "alice.retry" + UUID.randomUUID() + "@example.test");
    var bob = register("Bob Retry", "bob.retry" + UUID.randomUUID() + "@example.test");
    var conv = createConversation(alice, bob);

    // Schedule a message
    var sRes =
        mvc.perform(
                post("/api/scheduled-messages")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new ScheduleRequest(
                                conv.id(),
                                "Retry Test Message",
                                Instant.now().plusSeconds(3600),
                                "UTC"))))
            .andExpect(status().isCreated())
            .andReturn();
    var schedule = json.readValue(sRes.getResponse().getContentAsString(), ScheduledResponse.class);

    // 1. Attempting to retry a SCHEDULED message is rejected with 409 Conflict
    mvc.perform(
            post("/api/scheduled-messages/" + schedule.id() + "/retry")
                .with(csrf())
                .cookie(alice.cookie()))
        .andExpect(status().isConflict());

    // 2. Simulate worker setting status to FAILED in database
    var entity = scheduledRepo.findById(schedule.id()).orElseThrow();
    entity.setStatus(ScheduledStatus.FAILED);
    entity.setAttempts(3);
    entity.setFailedAt(Instant.now());
    entity.setFailureReason("SocketTimeoutException: Connection reset");
    scheduledRepo.saveAndFlush(entity);

    // Non-owner (Bob) attempts to retry Alice's message -> 404 Not Found
    mvc.perform(
            post("/api/scheduled-messages/" + schedule.id() + "/retry")
                .with(csrf())
                .cookie(bob.cookie()))
        .andExpect(status().isNotFound());

    // 3. Alice retries with a new future time
    Instant newTime = Instant.now().plusSeconds(7200);
    var retryRes =
        mvc.perform(
                post("/api/scheduled-messages/" + schedule.id() + "/retry")
                    .with(csrf())
                    .cookie(alice.cookie())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        json.writeValueAsString(
                            new RetryScheduleRequest(newTime, "America/New_York"))))
            .andExpect(status().isOk())
            .andReturn();

    var retried =
        json.readValue(retryRes.getResponse().getContentAsString(), ScheduledResponse.class);
    assertEquals(ScheduledStatus.SCHEDULED, retried.status());
    assertEquals(0, retried.attempts());
    assertNull(retried.failedAt());
    assertNull(retried.failureReason());
    assertEquals("America/New_York", retried.timezone());

    // Verify database state matches
    var dbEntity = scheduledRepo.findById(schedule.id()).orElseThrow();
    assertEquals(ScheduledStatus.SCHEDULED, dbEntity.getStatus());
    assertEquals(0, dbEntity.getAttempts());
    assertNull(dbEntity.getFailedAt());
    assertNull(dbEntity.getFailureReason());
  }
}
