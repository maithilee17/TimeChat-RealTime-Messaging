package com.timechat.api;

import java.time.Instant;
import java.util.*;
import org.springframework.http.*;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiExceptionHandler {
  record ErrorBody(
      Instant timestamp,
      int status,
      String error,
      String message,
      Map<String, String> fieldErrors) {}

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<ErrorBody> validation(MethodArgumentNotValidException e) {
    var fields = new LinkedHashMap<String, String>();
    e.getBindingResult()
        .getFieldErrors()
        .forEach(f -> fields.putIfAbsent(f.getField(), f.getDefaultMessage()));
    return ResponseEntity.badRequest()
        .body(
            new ErrorBody(
                Instant.now(),
                400,
                "Validation failed",
                "Please correct the highlighted fields",
                fields));
  }

  @ExceptionHandler(ResponseStatusException.class)
  ResponseEntity<ErrorBody> status(ResponseStatusException e) {
    return ResponseEntity.status(e.getStatusCode())
        .body(
            new ErrorBody(
                Instant.now(),
                e.getStatusCode().value(),
                "Request failed",
                e.getReason(),
                Map.of()));
  }
}
