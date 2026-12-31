package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import java.time.LocalDate;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/supply-inventory/{kind:finished|accessory}")
public class SupplyInventoryController {
  private final SupplyInventoryService service;
  private final InventoryMovements movements;

  public SupplyInventoryController(SupplyInventoryService service, InventoryMovements movements) {
    this.service = service;
    this.movements = movements;
  }

  @GetMapping
  public ApiResponse<?> list(@PathVariable String kind, @RequestParam(defaultValue = "") String keyword,
      @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "10") int pageSize) {
    return ApiResponse.ok(service.list(kind, keyword.strip(), page, pageSize));
  }

  @GetMapping("/{sku}")
  public ApiResponse<?> detail(@PathVariable String kind, @PathVariable long sku,
      @RequestParam(defaultValue = "false") boolean receipt) {
    return ApiResponse.ok(service.detail(kind, sku, receipt));
  }

  @GetMapping("/{sku}/history")
  public ApiResponse<?> history(@PathVariable String kind, @PathVariable long sku,
      @RequestParam(defaultValue = "") String action, @RequestParam(required = false) LocalDate start,
      @RequestParam(required = false) LocalDate end, @RequestParam(defaultValue = "1") int page,
      @RequestParam(defaultValue = "10") int pageSize) {
    return ApiResponse.ok(service.history(kind, sku, action, start, end, page, pageSize));
  }

  @PostMapping("/{sku}")
  public ApiResponse<?> save(@PathVariable String kind, @PathVariable long sku,
      @RequestBody InventoryMovements.Command command) {
    return ApiResponse.ok(movements.save(kind, sku, command));
  }
}
