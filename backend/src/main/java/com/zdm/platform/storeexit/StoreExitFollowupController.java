package com.zdm.platform.storeexit;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/stores")
public class StoreExitFollowupController {
  private static final String DELETE_PERMISSION = "admin.tenant.tenant-store-management.archived.delete";
  private final PermissionGuard permissionGuard;
  private final StoreExitFollowupService followups;

  public StoreExitFollowupController(PermissionGuard permissionGuard, StoreExitFollowupService followups) {
    this.permissionGuard = permissionGuard;
    this.followups = followups;
  }

  @GetMapping("/purge-follow-ups")
  public ApiResponse<List<StoreExitFollowupService.Notice>> followUps() {
    permissionGuard.requirePermission(DELETE_PERMISSION);
    return ApiResponse.ok(followups.outstanding());
  }

  @PostMapping("/{id}/purge-result/seen")
  public ApiResponse<Boolean> seen(@PathVariable Long id, @RequestParam String operationId) {
    permissionGuard.requirePermission(DELETE_PERMISSION);
    return ApiResponse.ok(followups.acknowledge(id, operationId));
  }
}
