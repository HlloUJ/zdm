package com.zdm.platform.warehouse;

import com.zdm.platform.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/warehouses")
public class WarehouseController {
  private final WarehouseService service;

  public WarehouseController(WarehouseService service) {
    this.service = service;
  }

  @GetMapping
  public ApiResponse<List<Warehouse>> list() {
    return ApiResponse.ok(service.list());
  }

  @PostMapping
  public ApiResponse<Warehouse> create(@Valid @RequestBody WarehouseRequest request) {
    return ApiResponse.ok(service.create(request));
  }

  @PutMapping("/{id}")
  public ApiResponse<Warehouse> update(@PathVariable Long id, @Valid @RequestBody WarehouseRequest request) {
    return ApiResponse.ok(service.update(id, request));
  }

  @GetMapping("/{id}/delete-check")
  public ApiResponse<Warehouse> checkDelete(@PathVariable Long id) {
    return ApiResponse.ok(service.checkDelete(id));
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Boolean> delete(@PathVariable Long id) {
    service.delete(id);
    return ApiResponse.ok(true);
  }

  @GetMapping("/{id}/status-check")
  public ApiResponse<Warehouse> checkStatus(@PathVariable Long id) {
    return ApiResponse.ok(service.checkStatus(id));
  }

  public record StatusRequest(
      @NotBlank @Pattern(regexp = "enabled|disabled", message = "启用状态无效") String status) {}

  @PatchMapping("/{id}/status")
  public ApiResponse<Warehouse> changeStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
    return ApiResponse.ok(service.changeStatus(id, request.status()));
  }
}
