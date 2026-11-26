package com.timechat.api;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.*;
import com.timechat.api.dto.ApiDtos.*;
import jakarta.servlet.http.Cookie;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.*;

@SpringBootTest(properties = "timechat.workers.enabled=false")
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AuthenticationSessionIntegrationTest {
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;

  @Test
  void loginCookieRestoresOnlyItsOwnAuthenticatedUser() throws Exception {
    register("Jiya", "jiya.session@example.test", "Password123!");
    register("Maithilee", "maithilee.session@example.test", "Password123!");
    var jiya = login("jiya.session@example.test", "Password123!");
    var maithilee = login("maithilee.session@example.test", "Password123!");

    mvc.perform(get("/api/auth/me").cookie(jiya))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Jiya"));
    mvc.perform(get("/api/auth/me").cookie(maithilee))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Maithilee"));
  }

  @Test
  void logoutRevokesOnlyThePresentedSession() throws Exception {
    register("Session Owner", "multi.session@example.test", "Password123!");
    var firstBrowser = login("multi.session@example.test", "Password123!");
    var secondBrowser = login("multi.session@example.test", "Password123!");

    mvc.perform(post("/api/auth/logout").with(csrf()).cookie(firstBrowser))
        .andExpect(status().isNoContent())
        .andExpect(
            header()
                .string(
                    "Set-Cookie",
                    org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("timechat_access="),
                        org.hamcrest.Matchers.containsString("Max-Age=0"),
                        org.hamcrest.Matchers.containsString("HttpOnly"),
                        org.hamcrest.Matchers.containsString("SameSite=Lax"))));

    mvc.perform(get("/api/auth/me").cookie(firstBrowser)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/me").cookie(secondBrowser))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value("multi.session@example.test"));
  }

  @Test
  void logoutWithoutAValidJwtStillClearsTheBrowserCookie() throws Exception {
    mvc.perform(
            post("/api/auth/logout").with(csrf()).cookie(new Cookie("timechat_access", "invalid")))
        .andExpect(status().isNoContent())
        .andExpect(
            header().string("Set-Cookie", org.hamcrest.Matchers.containsString("Max-Age=0")));
  }

  @Test
  void logoutWithoutCsrfTokenIsRejected() throws Exception {
    mvc.perform(post("/api/auth/logout")).andExpect(status().isForbidden());
  }

  private Cookie register(String name, String email, String password) throws Exception {
    var request = new RegisterRequest(name, email, password, "UTC");
    var result =
        mvc.perform(
                post("/api/auth/register")
                    .with(csrf())
                    .header("User-Agent", "TimeChat integration test")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(request)))
            .andExpect(status().isCreated())
            .andReturn();
    return accessCookie(result);
  }

  private Cookie login(String email, String password) throws Exception {
    var result =
        mvc.perform(
                post("/api/auth/login")
                    .with(csrf())
                    .header("User-Agent", "Independent test browser")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(json.writeValueAsString(new LoginRequest(email, password))))
            .andExpect(status().isOk())
            .andReturn();
    return accessCookie(result);
  }

  private Cookie accessCookie(MvcResult result) {
    var setCookie = result.getResponse().getHeader("Set-Cookie");
    var value = setCookie.substring("timechat_access=".length(), setCookie.indexOf(';'));
    return new Cookie("timechat_access", value);
  }
}
