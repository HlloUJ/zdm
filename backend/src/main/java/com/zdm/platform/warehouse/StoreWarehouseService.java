package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitRecoveryState;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;

abstract class StoreWarehouseService<W extends StoreWarehouse> extends WarehouseService<W> {
  // Join on the exact business, so opening one business never unlocks a different store type.
  private static final String DIRECTORY = """
      FROM tenants t JOIN accounts a ON a.id=t.account_id
      JOIN tenant_businesses b ON b.tenant_id=t.id AND b.business_type IN (:types) AND b.status='enabled'
      LEFT JOIN stores s ON s.tenant_id=t.id AND s.type=b.business_type AND s.status='enabled'
        AND (:allData OR s.created_by_account_id=:account)
      """;
  private static final String TENANT_SCOPE = " WHERE t.status='enabled' AND (:allData OR t.created_by_account_id=:account)";
  private final NamedParameterJdbcTemplate directory;
  private final StoreExitRecoveryState recovery;
  private final StoreExitTargetService targets;
  private final String createPermission;
  private final List<String> types;
  private final String tenantError;

  StoreWarehouseService(BaseMapper<W> mapper, PermissionGuard guard, CreatorNames creatorNames, JdbcTemplate jdbc,
      StoreExitRecoveryState recovery, StoreExitTargetService targets, String prefix, List<String> types, String tenantError) {
    super(mapper, guard, creatorNames, jdbc, prefix);
    directory = new NamedParameterJdbcTemplate(jdbc);
    this.recovery = recovery;
    this.targets = targets;
    this.createPermission = prefix + "create";
    this.types = types;
    this.tenantError = tenantError;
  }

  public record StoreOption(long id, String name) {}
  public record TenantOption(long id, String name, List<StoreOption> stores) {}
  private record Owner(long tenantId, String tenantName, String storeName) {}

  private MapSqlParameterSource scope(CurrentIdentity identity) {
    recovery.requireCatalogAvailable();
    return new MapSqlParameterSource("account", identity.accountId()).addValue("allData", DataScope.isAll(identity))
        .addValue("types", types);
  }

  public List<TenantOption> options() {
    var identity = requireAccess();
    guard.requirePermission(createPermission);
    var tenants = new LinkedHashMap<Long, TenantOption>();
    directory.query("SELECT t.id,a.display_name,s.id,s.name " + DIRECTORY + TENANT_SCOPE
        + " ORDER BY a.display_name,t.id,s.name,s.id", scope(identity), rs -> {
          long id = rs.getLong(1);
          String name = rs.getString(2);
          var tenant = tenants.computeIfAbsent(id, key -> new TenantOption(key, name, new ArrayList<>()));
          Long store = rs.getObject(3, Long.class);
          if (store != null && !recovery.blocks(store)) tenant.stores().add(new StoreOption(store, rs.getString(4)));
        });
    return List.copyOf(tenants.values());
  }

  @Override W profile(WarehouseRequest request) {
    W row = super.profile(request);
    row.setStoreId(request.storeId());
    return row;
  }

  @Override List<W> accessibleRows(List<W> rows, CurrentIdentity identity) {
    if (rows.isEmpty()) return rows;
    // Disabled owners stay identifiable in the list but are not eligible for new assignments.
    var owners = new HashMap<Long, Owner>();
    var ids = rows.stream().map(StoreWarehouse::getStoreId).distinct().toList();
    directory.query("""
        SELECT s.id,t.id,a.display_name,s.name FROM stores s
        JOIN tenants t ON t.id=s.tenant_id JOIN accounts a ON a.id=t.account_id
        WHERE s.id IN (:ids) AND s.type IN (:types)
          AND (:allData OR (t.created_by_account_id=:account AND s.created_by_account_id=:account))
        """, scope(identity).addValue("ids", ids), rs -> {
          owners.put(rs.getLong(1), new Owner(rs.getLong(2), rs.getString(3), rs.getString(4)));
        });
    return rows.stream().filter(row -> {
      var owner = owners.get(row.getStoreId());
      if (owner == null || recovery.blocks(row.getStoreId())) return false;
      row.setTenantId(owner.tenantId());
      row.setTenantName(owner.tenantName());
      row.setStoreName(owner.storeName());
      return true;
    }).toList();
  }

  @Override W lockRow(Long id) {
    // Take the parent lock first, as in the store exit transaction.
    var store = requireRow(id).getStoreId();
    if (!targets.lockStore(store)) throw new OperationBlockedException("所属门店不可用，请刷新后重试");
    W locked = super.lockRow(id);
    if (locked == null || !store.equals(locked.getStoreId())) {
      throw new OperationBlockedException("仓库资料已变化，请重新操作");
    }
    return locked;
  }

  @Override void checkAssignment(W existing, WarehouseRequest request) {
    if (!existing.getTenantId().equals(request.tenantId())) {
      throw new FieldValidationException("tenantId", "编辑时不能修改所属租户");
    }
    if (!existing.getStoreId().equals(request.storeId())) {
      throw new FieldValidationException("storeId", "编辑时不能修改所属门店");
    }
  }

  @Override void validateFields(WarehouseRequest request, Map<String, String> errors, boolean writing) {
    if (request.tenantId() == null) errors.put("tenantId", "请选择所属租户");
    if (request.storeId() == null) errors.put("storeId", "请选择所属门店");
    if (request.tenantId() == null || request.storeId() == null) return;
    // A multi-business tenant can contribute nulls for its other businesses. Check all matches.
    var matches = directory.queryForList("SELECT s.id " + DIRECTORY + " AND s.id=:store"
        + TENANT_SCOPE + " AND t.id=:tenant" + (writing ? " FOR UPDATE" : ""),
        scope(guard.identity()).addValue("store", request.storeId()).addValue("tenant", request.tenantId()), Long.class);
    if (matches.isEmpty()) errors.put("tenantId", tenantError);
    else if (!matches.contains(request.storeId()) || recovery.blocks(request.storeId())) {
      errors.put("storeId", "所属门店不可用，请核对门店类型和启用状态");
    }
  }

  @Override QueryWrapper<W> uniquenessScope(WarehouseRequest request) {
    return new QueryWrapper<W>().eq("store_id", request.storeId());
  }
}
