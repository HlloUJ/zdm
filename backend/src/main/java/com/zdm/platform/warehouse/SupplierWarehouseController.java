package com.zdm.platform.warehouse;

import com.zdm.platform.common.ApiResponse;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/supplier-warehouses")
public class SupplierWarehouseController extends WarehouseEndpoints<SupplierWarehouse> {
  private final SupplierWarehouseService suppliers;

  public SupplierWarehouseController(SupplierWarehouseService service) {
    super(service);
    suppliers = service;
  }

  @GetMapping("/supplier-options")
  public ApiResponse<List<SupplierWarehouseService.Option>> options() {
    return ApiResponse.ok(suppliers.options());
  }
}
