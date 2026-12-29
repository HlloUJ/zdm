package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import java.time.LocalDate;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/purchase-costs/{kind:finished|accessory|slab}")
public class PurchaseCostController {
  private final PurchaseCosts costs;
  private final PurchaseCostLogs logs;
  private final PurchaseCostDetails details;

  public PurchaseCostController(PurchaseCosts costs, PurchaseCostLogs logs, PurchaseCostDetails details) {
    this.costs = costs;
    this.logs = logs;
    this.details = details;
  }

  @GetMapping
  public ApiResponse<PurchaseCosts.Page> list(@PathVariable String kind,
      @RequestParam(defaultValue = "") String keyword,
      @RequestParam(defaultValue = "false") boolean missing,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int pageSize) {
    return ApiResponse.ok(costs.list(kind, keyword.strip(), missing, page, pageSize));
  }

  @GetMapping("/products/{productId}/items/{id}")
  public ApiResponse<PurchaseCostDetails.Detail> productDetail(@PathVariable String kind,
      @PathVariable long productId, @PathVariable long id) {
    return ApiResponse.ok(details.get(kind, productId, id));
  }

  @GetMapping("/logs")
  public ApiResponse<PurchaseCostLogs.Page> logs(@PathVariable String kind,
      @RequestParam(defaultValue = "") String keyword,
      @RequestParam(defaultValue = "") String operatorName,
      @RequestParam(required = false) LocalDate startDate, @RequestParam(required = false) LocalDate endDate,
      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int pageSize) {
    return ApiResponse.ok(logs.list(kind, keyword.strip(), operatorName.strip(), startDate, endDate, page, pageSize));
  }

  @GetMapping("/logs/{id}")
  public ApiResponse<PurchaseCostLogs.Amounts> detail(@PathVariable String kind, @PathVariable long id) {
    return ApiResponse.ok(logs.detail(kind, id));
  }

  @PutMapping
  public ApiResponse<Integer> save(@PathVariable String kind, @RequestBody List<PurchaseCosts.Edit> edits) {
    return ApiResponse.ok(costs.save(kind, edits));
  }
}
