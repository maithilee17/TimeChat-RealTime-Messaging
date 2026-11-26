package com.timechat;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@SpringBootApplication
public class TimeChatApplication {
  public static void main(String[] args) {
    SpringApplication.run(TimeChatApplication.class, args);
  }
}
