package com.zdm.platform.order;

import com.zdm.platform.common.ApiResponse;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/store/sales-orders")
public class SalesOrderConfirmationController {
  private final SalesOrderConfirmation confirmation;

  SalesOrderConfirmationController(SalesOrderConfirmation confirmation) {
    this.confirmation = confirmation;
  }

  @PostMapping("/{orderId}/confirm/check")
  public ApiResponse<SalesOrderConfirmation.Result> check(@PathVariable long orderId,
      @RequestBody SalesOrderConfirmation.Input input) {
    return ApiResponse.ok(confirmation.check(orderId, input));
  }

  @PostMapping("/{orderId}/confirm")
  public ApiResponse<SalesOrderConfirmation.Result> confirm(@PathVariable long orderId,
      @RequestBody SalesOrderConfirmation.Input input) {
    return ApiResponse.ok(confirmation.confirm(orderId, input));
  }
}
