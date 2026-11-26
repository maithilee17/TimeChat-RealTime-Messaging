package com.timechat.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.context.annotation.*;

@Configuration
public class OpenApiConfig {
  @Bean
  OpenAPI timeChatApi() {
    return new OpenAPI()
        .info(
            new Info()
                .title("TimeChat API")
                .version("0.1.0")
                .description("Authenticated real-time and scheduled messaging API."));
  }
}
