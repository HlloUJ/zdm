package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.security.PermissionGuard;
import jakarta.validation.Valid;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/slab-guide-price-setting")
public class SlabGuidePriceSettingController {
  private static final String PREFIX = "supply-chain.product-pricing.guide-price-setting";
  private final SlabGuidePriceSettingService service;
  private final PermissionGuard permissionGuard;

  public SlabGuidePriceSettingController(
      SlabGuidePriceSettingService service,
      PermissionGuard permissionGuard) {
    this.service = service;
    this.permissionGuard = permissionGuard;
  }

  @GetMapping
  public ApiResponse<SlabGuidePriceSetting> get() {
    if (!permissionGuard.hasPermission(PREFIX + ".view")) {
      CatalogPricingAccess.requireList(permissionGuard, "supply-chain.slab-pricing");
    }
    return ApiResponse.ok(service.getSetting());
  }

  @PutMapping
  public ApiResponse<SlabGuidePriceSetting> update(
      @Valid @RequestBody GuidePriceCoefficientRequest request) {
    permissionGuard.requirePermission(PREFIX + ".save");
    return ApiResponse.ok(service.saveSetting(request.priceCoefficient()));
  }
}
