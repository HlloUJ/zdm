package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/finished-markup-configurations")
public class FinishedMarkupConfigurationController {
  private static final String LEVEL_VIEW = "admin.tenant.store-level-management.view";
  private final FinishedMarkupConfigurationService service;
  private final PermissionGuard permissionGuard;

  public FinishedMarkupConfigurationController(FinishedMarkupConfigurationService service,
      PermissionGuard permissionGuard) {
    this.service = service;
    this.permissionGuard = permissionGuard;
  }

  @GetMapping
  public ApiResponse<List<FinishedMarkupConfiguration>> list() {
    permissionGuard.requirePermission(LEVEL_VIEW);
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(false)));
  }

  @GetMapping("/options")
  public ApiResponse<List<FinishedMarkupConfiguration>> options() {
    if (!permissionGuard.hasView("admin.finished-stock-management")) {
      permissionGuard.requireAnyPermission(LEVEL_VIEW, "admin.finished-stock-management.create",
          "admin.finished-stock-management.edit");
    }
    return ApiResponse.ok(permissionGuard.filterData(service.listConfigurations(true)));
  }
}
