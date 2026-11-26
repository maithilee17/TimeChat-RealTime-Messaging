package com.timechat.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(
    name = "timechat.workers.enabled",
    havingValue = "true",
    matchIfMissing = true)
public class ScheduledWorker {
  private static final Logger log = LoggerFactory.getLogger(ScheduledWorker.class);

  private final ScheduledClaimService claims;
  private final ScheduledDeliveryProcessor processor;
  private final ScheduledFailureService failures;

  public ScheduledWorker(
      ScheduledClaimService claims,
      ScheduledDeliveryProcessor processor,
      ScheduledFailureService failures) {
    this.claims = claims;
    this.processor = processor;
    this.failures = failures;
  }

  @Scheduled(fixedDelayString = "${timechat.scheduler.poll-ms}")
  public void poll() {
    claims.recover();
    for (var claim : claims.claimWithLease()) {
      try {
        processor.deliver(claim.id(), claim.leaseExpiresAt());
      } catch (Exception e) {
        log.warn(
            "Scheduled delivery failed for job {} ({})", claim.id(), e.getClass().getSimpleName());
        failures.failed(claim.id(), claim.leaseExpiresAt(), e);
      }
    }
  }
}
