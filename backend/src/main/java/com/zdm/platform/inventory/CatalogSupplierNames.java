package com.zdm.platform.inventory;

import com.zdm.platform.security.CurrentIdentityProvider;
import com.zdm.platform.security.DataScope;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Objects;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.stereotype.Service;

@Service
class CatalogSupplierNames {
  private final JdbcTemplate jdbc;
  private final CurrentIdentityProvider identities;
  CatalogSupplierNames(JdbcTemplate jdbc, CurrentIdentityProvider identities) {
    this.jdbc = jdbc;
    this.identities = identities;
  }

  <T extends ManagedCatalogProduct> List<T> attach(List<T> authorizedProducts) {
    var ids = authorizedProducts.stream().map(ManagedCatalogProduct::getSupplierId).filter(Objects::nonNull).distinct().toList();
    if (ids.isEmpty()) { return authorizedProducts; }
    var identity = identities.require();
    var args = new ArrayList<Object>(ids);
    args.add(DataScope.isAll(identity));
    args.add(identity.accountId());
    var names = new HashMap<Long, String>();
    String placeholders = String.join(",", Collections.nCopies(ids.size(), "?"));
    jdbc.query("SELECT id,name FROM suppliers WHERE owner_scope='platform' AND owner_id=0 AND id IN ("
        + placeholders + ") AND (? OR created_by_account_id=?)", (RowCallbackHandler) row ->
        names.put(row.getLong("id"), row.getString("name")), args.toArray());
    authorizedProducts.forEach(product -> product.setSupplierName(names.get(product.getSupplierId())));
    return authorizedProducts;
  }
}
