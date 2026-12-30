package com.zdm.platform.warehouse;

import com.zdm.platform.common.ApiResponse;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/internal-supplier-warehouses")
public class InternalSupplierWarehouseController extends WarehouseEndpoints<InternalSupplierWarehouse> {
  private final InternalSupplierWarehouseService warehouses;

  public InternalSupplierWarehouseController(InternalSupplierWarehouseService service) {
    super(service);
    warehouses = service;
  }

  @GetMapping("/tenant-options")
  public ApiResponse<List<StoreWarehouseService.TenantOption>> options() {
    return ApiResponse.ok(warehouses.options());
  }
}
