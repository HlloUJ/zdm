package com.zdm.platform.order;

import com.zdm.platform.common.ApiResponse;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/store/sales-orders/{orderId}/receipts")
public class SalesReceiptController {
  private final SalesReceiptService receipts;

  SalesReceiptController(SalesReceiptService receipts) {
    this.receipts = receipts;
  }

  @GetMapping("/context")
  public ApiResponse<SalesReceiptService.Snapshot> snapshot(@PathVariable long orderId, @RequestParam String context) {
    return ApiResponse.ok(receipts.snapshot(orderId, context));
  }

  @PostMapping("/proofs")
  public ApiResponse<String> upload(@PathVariable long orderId, @RequestParam String context,
      @RequestParam MultipartFile file) {
    return ApiResponse.ok(receipts.upload(orderId, context, file));
  }

  @DeleteMapping("/proofs/{proofId}")
  public ApiResponse<Void> release(@PathVariable long orderId, @RequestParam String context, @PathVariable long proofId) {
    receipts.release(orderId, context, proofId);
    return ApiResponse.ok(null);
  }

  @PostMapping
  public ApiResponse<Void> register(@PathVariable long orderId, @RequestBody SalesReceiptService.Input input) {
    receipts.register(orderId, input);
    return ApiResponse.ok(null);
  }
}
