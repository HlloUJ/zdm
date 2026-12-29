package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import java.time.LocalDate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/pricing-logs/{resource:finished-products|accessory-products|slabs}")
public class CatalogPricingLogController {
  private final CatalogPricingLogs logs;

  public CatalogPricingLogController(CatalogPricingLogs logs) {
    this.logs = logs;
  }

  @GetMapping
  public ApiResponse<CatalogPricingLogs.Page> list(@PathVariable String resource,
      @RequestParam(defaultValue = "") String keyword, @RequestParam(defaultValue = "") String operatorName,
      @RequestParam(required = false) LocalDate startDate, @RequestParam(required = false) LocalDate endDate,
      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int pageSize) {
    return ApiResponse.ok(logs.list(resource, keyword, operatorName, startDate, endDate, page, pageSize));
  }

  @GetMapping("/{id}")
  public ApiResponse<CatalogPricingLogs.Row> detail(@PathVariable String resource, @PathVariable long id,
      @RequestParam(required = false) Long skuId) {
    return ApiResponse.ok(logs.detail(resource, id, skuId));
  }
}
