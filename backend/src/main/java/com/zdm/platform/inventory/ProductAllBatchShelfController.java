package com.zdm.platform.inventory;

import com.zdm.platform.common.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.List;
import java.util.Map;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin")
public class ProductAllBatchShelfController {
  private final ProductAllBatchShelfService service;
  public ProductAllBatchShelfController(ProductAllBatchShelfService service) { this.service = service; }
  public record RecoveryRequest(@NotEmpty List<@NotNull @Positive Long> ids,
      @NotNull String source, @NotNull String target) {}

  @PostMapping("/{resource:finished-products|accessory-products}/source-recovery")
  public ApiResponse<OperationsBatchShelfService.Result> recover(@PathVariable String resource,
      @Valid @RequestBody RecoveryRequest request) {
    return ApiResponse.ok(service.recover(resource, request.ids(), request.source(), request.target()));
  }

  public record Request(@NotEmpty List<@NotNull @Positive Long> ids,
      Map<Long,String> editVersions) {}

  @PostMapping("/{resource:finished-products|accessory-products|slabs|store-finished-products|store-accessory-products}/batch-delete")
  public ApiResponse<OperationsBatchShelfService.Result> delete(@PathVariable String resource,
      @Valid @RequestBody Request request) {
    return ApiResponse.ok(service.delete(resource, request.ids(), request.editVersions()));
  }
  @PostMapping("/{resource:finished-products|accessory-products|slabs|store-finished-products|store-accessory-products}/all-batch-shelf")
  public ApiResponse<OperationsBatchShelfService.Result> shelf(@PathVariable String resource,
      @Valid @RequestBody Request request) {
    return ApiResponse.ok(service.shelf(resource, request.ids(), request.editVersions()));
  }
}
