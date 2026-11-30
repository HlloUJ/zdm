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
  private final com.zdm.platform.media.MediaStorageService storage;
  private final BundleOperations operations;
  private final BundleCatalog catalog;
  private final BundleReader reader;
  private final CityPartnerStoreScope scopes;
  private final StoreFinishedProductController finished;
  private final StoreAccessoryProductController accessories;
  private final StoreServiceCatalog services;
  BundleController(BundleOperations operations,BundleCatalog catalog,BundleReader reader,CityPartnerStoreScope scopes,
      StoreFinishedProductController finished, StoreAccessoryProductController accessories,StoreServiceCatalog services,com.zdm.platform.media.MediaStorageService storage) {
    this.storage=storage;
    this.operations=operations;this.catalog=catalog;this.reader=reader;this.scopes=scopes;
    this.finished=finished;this.accessories=accessories;this.services=services;
  }
  @GetMapping("/page") @Transactional(readOnly=true)
  public ApiResponse<?> page(@RequestParam(defaultValue="all") String tab,@RequestParam(defaultValue="") String keyword,
      @RequestParam(required=false) String member,@RequestParam(defaultValue="1") int page) {
    var s=operations.store();
    return ApiResponse.ok(Map.of("context",StoreSelectionCatalog.key(s),"page",reader.search(s,tab,keyword,member,page)));
  }
  @GetMapping("/suggestions") @Transactional(readOnly=true)
  public ApiResponse<?> suggestions(@RequestParam String tab,@RequestParam String keyword) {
    return ApiResponse.ok(reader.suggest(operations.store(),tab,keyword));
  }
  @GetMapping("/catalog") @Transactional(readOnly=true)
  public ApiResponse<?> catalog() {
    var s=operations.store();
    return ApiResponse.ok(Map.of("context",StoreSelectionCatalog.key(s),"categories",catalog.categories(s),
        "products",catalog.products(s,null).values().stream().filter(BundleCatalog.Product::available).toList()));
  }
  @GetMapping("/services/{id}/images/{mediaId}")
  public org.springframework.http.ResponseEntity<org.springframework.core.io.Resource> serviceImage(@PathVariable long id,@PathVariable long mediaId) {
    var image=services.imageForStore(operations.store(),id,mediaId);
    return org.springframework.http.ResponseEntity.ok().contentType(org.springframework.http.MediaType.parseMediaType(image.getMimeType()))
        .header("X-Content-Type-Options","nosniff").header("Cache-Control","private, no-store").body(storage.load(image.getStorageKey()));
  }
  @GetMapping("/related/{type}/{id}") @Transactional(readOnly=true)
  public ApiResponse<?> related(@PathVariable String type,@PathVariable long id) {
    switch(type) {
      case "finished" -> finished.detail(id);
      case "accessory" -> accessories.detail(id);
      case "service" -> services.lookup(id,false);
      default -> throw new IllegalArgumentException("商品类型无效");
    }
    return ApiResponse.ok(reader.related(scopes.require(),BundleCatalog.key(type,id)));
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
