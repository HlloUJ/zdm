package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/accessory-markup-configurations")
public class AccessoryMarkupConfigurationController {
  private static final String LEVEL_VIEW = "admin.tenant.store-level-management.view";
  private final AccessoryMarkupConfigurationService service;
  private final PermissionGuard permissionGuard;

  public AccessoryMarkupConfigurationController(AccessoryMarkupConfigurationService service,
      PermissionGuard permissionGuard) {
    this.service = service;
    this.permissionGuard = permissionGuard;
  }

  @GetMapping
  public ApiResponse<List<AccessoryMarkupConfiguration>> list() {
    permissionGuard.requirePermission(LEVEL_VIEW);
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(false)));
  }

  @GetMapping("/options")
  public ApiResponse<List<AccessoryMarkupConfiguration>> options() {
    if (!permissionGuard.hasView("admin.accessory-management")) {
      permissionGuard.requireAnyPermission(LEVEL_VIEW, "admin.accessory-management.create",
          "admin.accessory-management.edit");
    }
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(true)));
  }
}
