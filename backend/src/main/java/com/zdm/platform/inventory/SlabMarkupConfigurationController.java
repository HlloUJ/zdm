package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/slab-markup-configurations")
public class SlabMarkupConfigurationController {
  private static final String LEVEL_VIEW = "supply-chain.product-pricing.store-level-coefficient.view";
  private final SlabMarkupConfigurationService service;
  private final PermissionGuard permissionGuard;

  public SlabMarkupConfigurationController(
      SlabMarkupConfigurationService service,
      PermissionGuard permissionGuard) {
    this.service = service;
    this.permissionGuard = permissionGuard;
  }

  @GetMapping
  public ApiResponse<List<SlabMarkupConfiguration>> list() {
    permissionGuard.requirePermission(LEVEL_VIEW);
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(false)));
  }

  @GetMapping("/options")
  public ApiResponse<List<SlabMarkupConfiguration>> options() {
    if (!permissionGuard.hasPermission(LEVEL_VIEW)) {
      CatalogPricingAccess.requireList(permissionGuard, "supply-chain.slab-pricing");
    }
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(true)));
  }
}
