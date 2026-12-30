package com.zdm.platform.warehouse;

import com.zdm.platform.common.ApiResponse;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/partner-store-warehouses")
public class PartnerStoreWarehouseController extends WarehouseEndpoints<PartnerStoreWarehouse> {
  private final PartnerStoreWarehouseService partners;

  public PartnerStoreWarehouseController(PartnerStoreWarehouseService service) {
    super(service);
    partners = service;
  }

  @GetMapping("/tenant-options")
  public ApiResponse<List<StoreWarehouseService.TenantOption>> options() {
    return ApiResponse.ok(partners.options());
  }
}
