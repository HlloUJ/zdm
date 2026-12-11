package com.zdm.platform.bundle;

import com.zdm.platform.common.ApiResponse;
import com.zdm.platform.inventory.*;
import com.zdm.platform.storeservice.StoreServiceCatalog;
import java.util.*;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/admin/store-bundles")
public class BundleController {
  public record Save(String context,Long id,List<BundleOperations.Input> members) {}
  public record Action(String context,String action,List<Long> ids) {}
  public record Failure(Long id,String reason) {}
  public record Result(int successCount,List<Failure> failures) {}
  record Catalog(String context, List<BundleCatalog.Category> categories, List<BundleCatalog.Product> products,
      BundleReader.Bundle bundle) {}
  record Detail(String context, BundleCatalog.Product product, Object information, boolean canAdd) {}
  private final com.zdm.platform.media.MediaStorageService storage;
  private final BundleOperations operations;
  private final BundleCatalog catalog;
  private final BundleReader reader;
  private final StoreServiceCatalog services;
  BundleController(BundleOperations operations,BundleCatalog catalog,BundleReader reader,
      StoreServiceCatalog services,com.zdm.platform.media.MediaStorageService storage) {
    this.storage=storage;
    this.operations=operations;this.catalog=catalog;this.reader=reader;
    this.services=services;
  }
  @GetMapping("/page") @Transactional(readOnly=true)
  public ApiResponse<?> page(@RequestParam(defaultValue="all") String tab,@RequestParam(defaultValue="") String keyword,
      @RequestParam(required=false) String member,@RequestParam(defaultValue="1") int page,
      @RequestParam(defaultValue="10") int pageSize) {
    var s=operations.store();
    return ApiResponse.ok(Map.of("context",StoreSelectionCatalog.key(s),"page",reader.search(s,tab,keyword,member,page,pageSize)));
  }
  @GetMapping("/suggestions") @Transactional(readOnly=true)
  public ApiResponse<?> suggestions(@RequestParam String tab,@RequestParam String keyword) {
    return ApiResponse.ok(reader.suggest(operations.store(),tab,keyword));
  }
  @GetMapping("/catalog") @Transactional(readOnly=true)
  public ApiResponse<Catalog> catalog(@RequestParam(defaultValue = "false") boolean creating,
      @RequestParam(required = false) Long bundleId) {
    var store = operations.store();
    var current = catalog.products(store, null);
    var products = current.values().stream()
        .filter(creating ? BundleCatalog.Product::availableForCreation : BundleCatalog.Product::available)
        .toList();
    var bundle = bundleId == null ? null : reader.find(store, bundleId, current);
    if (bundle != null && "recycle".equals(bundle.shelf())) {
      throw new IllegalArgumentException("回收站套装不可编辑");
    }
    return ApiResponse.ok(new Catalog(StoreSelectionCatalog.key(store), catalog.categories(store), products, bundle));
  }

  @GetMapping("/products/{type}/{id}") @Transactional(readOnly=true)
  public ApiResponse<Detail> detail(@PathVariable String type, @PathVariable long id,
      @RequestParam(defaultValue = "false") boolean creating) {
    var store = operations.store();
    var detail = catalog.detail(type, id);
    boolean canAdd = creating ? detail.product().availableForCreation() : detail.product().available();
    return ApiResponse.ok(new Detail(StoreSelectionCatalog.key(store), detail.product(), detail.information(), canAdd));
  }
  @GetMapping("/services/{id}/images/{mediaId}")
  public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> serviceImage(@PathVariable long id,@PathVariable long mediaId) {
    var image=services.imageForStore(operations.store(),id,mediaId);
    return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.parseMediaType(image.getMimeType()))
        .header("X-Content-Type-Options","nosniff").header("Cache-Control","private, no-store").body(storage.load(image.getStorageKey()));
  }
  @PostMapping("/save") public ApiResponse<Long> save(@RequestBody Save input) {
    return ApiResponse.ok(operations.save(input.context(),input.id(),input.members()));
  }
  @PostMapping("/actions") public ApiResponse<Result> actions(@RequestBody Action input) {
    operations.store();
    if("clear-recycle".equals(input.action())) return ApiResponse.ok(new Result(operations.clear(input.context()),List.of()));
    if(input.ids()==null||input.ids().isEmpty()||input.ids().stream().anyMatch(Objects::isNull)) throw new IllegalArgumentException("请选择组合套装");
    int succeeded=0; List<Failure> failures=new ArrayList<>();
    for(long id:new LinkedHashSet<>(input.ids())) {
      try {operations.change(input.context(),id,input.action()); succeeded++;}
      catch(IllegalArgumentException ex) {failures.add(new Failure(id,ex.getMessage()));}
    }
    return ApiResponse.ok(new Result(succeeded,failures));
  }
}
