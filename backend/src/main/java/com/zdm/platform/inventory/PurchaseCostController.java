package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import java.util.List;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/purchase-costs/{kind:finished|accessory|slab}")
public class PurchaseCostController {
  private final PurchaseCosts costs;

  public PurchaseCostController(PurchaseCosts costs) {
    this.costs = costs;
  }

  @GetMapping
  public ApiResponse<PurchaseCosts.Page> list(@PathVariable String kind,
      @RequestParam(defaultValue = "") String keyword,
      @RequestParam(defaultValue = "false") boolean missing,
      @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "20") int pageSize) {
    return ApiResponse.ok(costs.list(kind, keyword.strip(), missing, page, pageSize));
  }

  @PutMapping
  public ApiResponse<Integer> save(@PathVariable String kind, @RequestBody List<PurchaseCosts.Edit> edits) {
    return ApiResponse.ok(costs.save(kind, edits));
  }
}
