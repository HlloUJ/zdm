package com.zdm.platform.warehouse;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.common.GlobalExceptionHandler.InvalidField;
import com.zdm.platform.common.GlobalExceptionHandler.ValidationFailure;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import java.util.List;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.BindingResult;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/warehouses")
public class WarehouseController extends WarehouseEndpoints<Warehouse> {
  public WarehouseController(PlatformWarehouseService service) {
    super(service);
  }
}

abstract class WarehouseEndpoints<W extends Warehouse> {
  private final WarehouseService<W> service;

  WarehouseEndpoints(WarehouseService<W> service) {
    this.service = service;
  }

  @GetMapping
  public ApiResponse<List<W>> list() {
    return ApiResponse.ok(service.list());
  }

  @PostMapping
  public ApiResponse<W> create(@Valid @RequestBody WarehouseRequest request, BindingResult fields) {
    return ApiResponse.ok(service.create(request, fields));
  }

  @PutMapping("/{id}")
  public ApiResponse<W> update(@PathVariable Long id, @Valid @RequestBody WarehouseRequest request,
      BindingResult fields) {
    return ApiResponse.ok(service.update(id, request, fields));
  }

  @PostMapping("/profile-check")
  public ApiResponse<Boolean> checkProfile(@RequestParam(required = false) Long id,
      @Valid @RequestBody WarehouseRequest request, BindingResult fields) {
    service.checkProfile(id, request, fields);
    return ApiResponse.ok(true);
  }

  @ExceptionHandler(WarehouseService.InvalidProfile.class)
  public ResponseEntity<ValidationFailure> invalidProfile(WarehouseService.InvalidProfile error) {
    var fields = error.messages.entrySet().stream().map(e -> new InvalidField(e.getKey(), e.getValue())).toList();
    // Keep the single-field header for older clients while exposing every field to the form.
    var first = fields.getFirst();
    return ResponseEntity.badRequest().header("X-Zdm-Invalid-Field", first.field())
        .body(new ValidationFailure(400, first.message(), null, fields));
  }

  @GetMapping("/{id}/delete-check")
  public ApiResponse<W> checkDelete(@PathVariable Long id) {
    return ApiResponse.ok(service.checkDelete(id));
  }

  @DeleteMapping("/{id}")
  public ApiResponse<Boolean> delete(@PathVariable Long id) {
    service.delete(id);
    return ApiResponse.ok(true);
  }

  @GetMapping("/{id}/status-check")
  public ApiResponse<W> checkStatus(@PathVariable Long id) {
    return ApiResponse.ok(service.checkStatus(id));
  }

  public record StatusRequest(
      @NotBlank @Pattern(regexp = "enabled|disabled", message = "启用状态无效") String status) {}

  @PatchMapping("/{id}/status")
  public ApiResponse<W> changeStatus(@PathVariable Long id, @Valid @RequestBody StatusRequest request) {
    return ApiResponse.ok(service.changeStatus(id, request.status()));
  }
}
