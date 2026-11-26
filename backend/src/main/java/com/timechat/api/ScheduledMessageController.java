package com.timechat.api;

import com.timechat.api.dto.ApiDtos.*;
import com.timechat.service.ScheduledMessageService;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/scheduled-messages")
public class ScheduledMessageController {
  private final ScheduledMessageService service;
  private final ApiMapper mapper;

  public ScheduledMessageController(ScheduledMessageService service, ApiMapper mapper) {
    this.service = service;
    this.mapper = mapper;
  }

  @GetMapping
  public PageResponse<ScheduledResponse> list(
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size,
      @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "") String q,
      @RequestParam(defaultValue = "scheduledFor,asc") String sort,
      Authentication auth) {
    var me = CurrentUser.id(auth);
    var p = service.search(me, status, q, page, size, sort);
    return new PageResponse<>(
        p.map(s -> mapper.scheduled(s, me)).getContent(),
        p.getNumber(),
        p.getSize(),
        p.getTotalElements(),
        p.getTotalPages());
  }

  @GetMapping("/summary")
  public ScheduleSummaryResponse summary(Authentication auth) {
    var me = CurrentUser.id(auth);
    return service.summary(me);
  }

  @PostMapping
  public ResponseEntity<ScheduledResponse> create(
      @Valid @RequestBody ScheduleRequest r, Authentication auth) {
    var me = CurrentUser.id(auth);
    var s = service.create(me, r.conversationId(), r.content(), r.scheduledFor(), r.timezone());
    return ResponseEntity.status(HttpStatus.CREATED).body(mapper.scheduled(s, me));
  }

  @GetMapping("/{id}")
  public ScheduledResponse get(@PathVariable UUID id, Authentication auth) {
    var me = CurrentUser.id(auth);
    return mapper.scheduled(service.get(me, id), me);
  }

  @PutMapping("/{id}")
  public ScheduledResponse update(
      @PathVariable UUID id, @Valid @RequestBody UpdateScheduleRequest r, Authentication auth) {
    var me = CurrentUser.id(auth);
    return mapper.scheduled(
        service.update(me, id, r.content(), r.scheduledFor(), r.timezone()), me);
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void cancel(@PathVariable UUID id, Authentication auth) {
    service.cancel(CurrentUser.id(auth), id);
  }

  @PostMapping("/{id}/retry")
  public ResponseEntity<ScheduledResponse> retry(
      @PathVariable UUID id,
      @RequestBody(required = false) RetryScheduleRequest r,
      Authentication auth) {
    var me = CurrentUser.id(auth);
    var targetWhen = r != null ? r.scheduledFor() : null;
    var targetTz = r != null ? r.timezone() : null;
    var retried = service.retry(me, id, targetWhen, targetTz);
    return ResponseEntity.ok(mapper.scheduled(retried, me));
  }
}
