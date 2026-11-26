package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.repository.UserRepository;
import org.springframework.data.domain.*;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/users")
public class UserController {
  private final UserRepository users;
  private final ApiMapper mapper;

  public UserController(UserRepository u, ApiMapper m) {
    this.users = u;
    this.mapper = m;
  }

  @GetMapping("/search")
  public PageResponse<UserResponse> search(
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "0") int page,
      Authentication a) {
    var me = CurrentUser.id(a);
    String trimmed = q == null ? "" : q.trim();
    var pageRequest = PageRequest.of(Math.max(0, page), 20);
    var p = users.searchExcludingUser(trimmed, me, pageRequest);
    return new PageResponse<>(
        p.getContent().stream().map(mapper::user).toList(),
        p.getNumber(),
        p.getSize(),
        p.getTotalElements(),
        p.getTotalPages());
  }
}
