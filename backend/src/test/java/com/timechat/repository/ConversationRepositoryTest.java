package com.timechat.repository;

import static org.junit.jupiter.api.Assertions.*;

import com.timechat.domain.Conversation;
import com.timechat.domain.User;
import java.time.Instant;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

@SpringBootTest(properties = {"timechat.workers.enabled=false"})
@ActiveProfiles("test")
@Transactional
class ConversationRepositoryTest {

  @Autowired private ConversationRepository conversationRepository;

  @Autowired private UserRepository userRepository;

  @jakarta.persistence.PersistenceContext private jakarta.persistence.EntityManager entityManager;

  private User createUser(String email, String name) {
    User user = new User();
    user.setEmail(email);
    user.setDisplayName(name);
    user.setPasswordHash("hashed_pass");
    user.setTimezone("UTC");
    return userRepository.save(user);
  }

  private Conversation createConversation(User creator, User participant, Instant updatedAt) {
    Conversation conversation = new Conversation();
    conversation.setCreatedBy(creator);
    conversation.getMembers().add(creator);
    conversation.getMembers().add(participant);
    conversation = conversationRepository.save(conversation);
    if (updatedAt != null) {
      conversation.setUpdatedAt(updatedAt);
      conversation = conversationRepository.save(conversation);
    }
    return conversation;
  }

  @Test
  void findAllForUserReturnsBothParticipantsAndPreservesFullMembership() {
    User user1 = createUser("user1@example.com", "User One");
    User user2 = createUser("user2@example.com", "User Two");

    Conversation conversation = createConversation(user1, user2, Instant.now());
    entityManager.flush();
    entityManager.clear();

    List<Conversation> result = conversationRepository.findAllForUser(user1.getId());
    assertEquals(1, result.size());

    Conversation retrieved = result.getFirst();
    assertEquals(conversation.getId(), retrieved.getId());
    assertEquals(
        2,
        retrieved.getMembers().size(),
        "Conversation must contain both participants, not just the authenticated user");
    assertTrue(retrieved.getMembers().stream().anyMatch(m -> m.getId().equals(user1.getId())));
    assertTrue(retrieved.getMembers().stream().anyMatch(m -> m.getId().equals(user2.getId())));
  }

  @Test
  void findAllForUserWithMultipleConversationsAndUnrelatedUsers() {
    User user1 = createUser("multi1@example.com", "Multi One");
    User user2 = createUser("multi2@example.com", "Multi Two");
    User user3 = createUser("multi3@example.com", "Multi Three");

    Instant t1 = Instant.now().minusSeconds(100);
    Instant t2 = Instant.now().minusSeconds(50);
    Instant t3 = Instant.now();

    Conversation c1 = createConversation(user1, user2, t1);
    Conversation c2 = createConversation(user1, user3, t3);
    Conversation c3 = createConversation(user2, user3, t2); // Unrelated to user1
    entityManager.flush();
    entityManager.clear();

    List<Conversation> result = conversationRepository.findAllForUser(user1.getId());

    assertEquals(2, result.size(), "Should only return conversations user1 belongs to");
    assertEquals(c2.getId(), result.get(0).getId(), "Should be ordered by updatedAt desc");
    assertEquals(c1.getId(), result.get(1).getId(), "Should be ordered by updatedAt desc");

    for (Conversation conv : result) {
      assertEquals(
          2, conv.getMembers().size(), "Each conversation must have both members populated");
    }
  }
}
