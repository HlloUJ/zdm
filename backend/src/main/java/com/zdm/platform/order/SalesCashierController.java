package com.zdm.platform.order;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.media.MediaAsset;
import com.zdm.platform.media.MediaStorageService;
import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping("/api/store/sales-orders")
public class SalesCashierController {
  private final SalesCashierService cashier;
  private final MediaStorageService storage;

  SalesCashierController(SalesCashierService cashier, MediaStorageService storage) {
    this.cashier = cashier;
    this.storage = storage;
  }

  @GetMapping("/cashier/owners")
  public ApiResponse<java.util.List<StoreSalesOrderService.Owner>> owners(@RequestParam String context) {
    return ApiResponse.ok(cashier.owners(context));
  }

  @PostMapping("/cashier/customer")
  public ApiResponse<SalesCashierService.CustomerCheck> customer(@RequestBody SalesCashierService.Lookup lookup) {
    return ApiResponse.ok(cashier.checkCustomer(lookup));
  }

  @PostMapping("/cashier/check")
  public ApiResponse<java.util.Map<String, SalesCashierService.Issue>> check(
      @RequestBody SalesCashierService.Check input) {
    return ApiResponse.ok(cashier.check(input));
  }

  @GetMapping("/cashier/catalog")
  public ApiResponse<SalesCashierCatalog.Result> catalog(@RequestParam String context,
      @RequestParam(required = false) String keyword, @RequestParam(required = false) String product) {
    return ApiResponse.ok(cashier.search(context, keyword, product));
  }

  @GetMapping("/{orderId}/edit")
  public ApiResponse<SalesCashierService.EditOrder> edit(@PathVariable long orderId, @RequestParam String context) {
    return ApiResponse.ok(cashier.edit(context, orderId));
  }

  @GetMapping("/{orderId}/copy")
  public ApiResponse<SalesCashierService.EditOrder> copy(@PathVariable long orderId, @RequestParam String context) {
    return ApiResponse.ok(cashier.copy(context, orderId));
  }

  @PutMapping("/{orderId}")
  public ApiResponse<SalesCashierService.Created> update(@PathVariable long orderId,
      @RequestBody SalesCashierService.EditInput input) {
    return ApiResponse.ok(cashier.update(orderId, input));
  }

  @PostMapping
  public ApiResponse<SalesCashierService.Created> create(@RequestBody SalesCashierService.Input input) {
    try {
      return ApiResponse.ok(cashier.create(input));
    } catch (SalesCashierService.UnavailableLine error) {
      throw new com.zdm.platform.common.OperationBlockedException(error.getMessage());
    }
  }

  @PostMapping("/cashier/images")
  public ApiResponse<Long> uploadImage(@RequestParam String context, @RequestParam MultipartFile file) {
    return ApiResponse.ok(cashier.uploadImage(context, file));
  }

  @DeleteMapping("/cashier/images")
  public ApiResponse<Boolean> releaseImage(@RequestParam String context, @RequestParam long mediaId) {
    cashier.releaseImage(context, mediaId);
    return ApiResponse.ok(true);
  }

  @GetMapping("/cashier/services/{serviceId}/images/{imageId}")
  public ResponseEntity<Resource> catalogImage(@PathVariable long serviceId, @PathVariable long imageId) {
    return image(cashier.catalogImage(serviceId, imageId));
  }

  @GetMapping("/{orderId}/images/{imageId}")
  public ResponseEntity<Resource> orderImage(@PathVariable long orderId, @PathVariable long imageId) {
    return image(cashier.orderImage(orderId, imageId));
  }

  private ResponseEntity<Resource> image(MediaAsset asset) {
    return ResponseEntity.ok().contentType(MediaType.parseMediaType(asset.getMimeType()))
        .header("X-Content-Type-Options", "nosniff").header("Cache-Control", "private, no-store")
        .body(storage.load(asset.getStorageKey()));
  }
}
