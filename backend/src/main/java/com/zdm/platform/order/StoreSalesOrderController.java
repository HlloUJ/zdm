package com.zdm.platform.order;

import com.zdm.platform.common.ApiResponse;
import java.time.LocalDate;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/store/sales-orders")
public class StoreSalesOrderController {
  private final StoreSalesOrderService orders;

  private final SalesOrderConfirmation confirmation;

  public StoreSalesOrderController(StoreSalesOrderService orders, SalesOrderConfirmation confirmation) {
    this.confirmation = confirmation;
    this.orders = orders;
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

  @GetMapping
  public ApiResponse<StoreSalesOrderService.Page> list(
      @RequestParam(required = false) String status,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "10") int pageSize,
      @RequestParam(required = false) String keyword,
      @RequestParam(required = false) Long owner,
      @RequestParam(required = false) String payment,
      @RequestParam(required = false) String shipment,
      @RequestParam(required = false) String warning,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate start,
      @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate end) {
    return ApiResponse.ok(orders.list(new StoreSalesOrderService.Query(
        status, page, pageSize, keyword, owner, payment, shipment, warning, start, end)));
  }
}
