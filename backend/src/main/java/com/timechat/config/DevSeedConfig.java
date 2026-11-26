package com.timechat.config;

import com.timechat.domain.*;
import com.timechat.repository.*;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

@Configuration
@Profile("dev-seed")
public class DevSeedConfig {
  @Bean
  CommandLineRunner seedDemoUsers(
      UserRepository users,
      ConversationRepository conversations,
      MessageRepository messages,
      PasswordEncoder encoder) {
    return args -> seed(users, conversations, messages, encoder);
  }

  @Transactional
  void seed(
      UserRepository users,
      ConversationRepository conversations,
      MessageRepository messages,
      PasswordEncoder encoder) {
    if (users.findByEmailIgnoreCase("ava@timechat.dev").isPresent()) return;
    var ava = new User();
    ava.setEmail("ava@timechat.dev");
    ava.setDisplayName("Ava Demo");
    ava.setPasswordHash(encoder.encode("DemoPass123!"));
    ava.setTimezone("Asia/Calcutta");
    users.save(ava);
    var noah = new User();
    noah.setEmail("noah@timechat.dev");
    noah.setDisplayName("Noah Demo");
    noah.setPasswordHash(encoder.encode("DemoPass123!"));
    noah.setTimezone("Europe/London");
    users.save(noah);
    var c = new Conversation();
    c.setCreatedBy(ava);
    c.getMembers().add(ava);
    c.getMembers().add(noah);
    conversations.save(c);
    var m = new Message();
    m.setConversation(c);
    m.setSender(noah);
    m.setContent("Welcome to the TimeChat development workspace.");
    messages.save(m);
  }
}
