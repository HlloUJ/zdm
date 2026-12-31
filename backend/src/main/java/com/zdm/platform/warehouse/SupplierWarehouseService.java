package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class SupplierWarehouseService extends WarehouseService<SupplierWarehouse> {
  private static final String PREFIX = "supply-chain.warehouse-management.supplier.";
  private static final String SCOPE = """
      FROM suppliers WHERE owner_scope='platform' AND owner_id=0
        AND tenant_id IS NULL AND store_id IS NULL
        AND (:allData OR created_by_account_id=:account)
      """;
  private static final String SELECTABLE = SCOPE + " AND deleted_at IS NULL AND status='enabled'";
  private final NamedParameterJdbcTemplate directory;

  public SupplierWarehouseService(SupplierWarehouseMapper mapper, PermissionGuard guard,
      CreatorNames creatorNames, JdbcTemplate jdbc) {
    super(mapper, guard, creatorNames, jdbc, PREFIX);
    directory = new NamedParameterJdbcTemplate(jdbc);
  }

  public record Option(long id, String name) {}

  private MapSqlParameterSource scope(CurrentIdentity identity) {
    return new MapSqlParameterSource("account", identity.accountId()).addValue("allData", DataScope.isAll(identity));
  }

  public List<Option> options() {
    var identity = requireAccess();
    guard.requireAnyPermission(PREFIX + "create", PREFIX + "edit");
    return directory.query("SELECT id, name " + SELECTABLE + " ORDER BY name, id", scope(identity),
        (rs, i) -> new Option(rs.getLong("id"), rs.getString("name")));
  }

  @Override SupplierWarehouse newRow() { return new SupplierWarehouse(); }

  @Override SupplierWarehouse profile(WarehouseRequest request) {
    var row = super.profile(request);
    row.setSupplierId(request.supplierId());
    return row;
  }

  @Override List<SupplierWarehouse> accessibleRows(List<SupplierWarehouse> rows, CurrentIdentity identity) {
    if (rows.isEmpty()) return rows;
    var ids = rows.stream().map(SupplierWarehouse::getSupplierId).distinct().toList();
    var names = new HashMap<Long, String>();
    // A soft-deleted supplier must not erase its warehouses or reappear as a selectable supplier.
    directory.query("SELECT id, IF(deleted_at IS NULL, name, '供应商已删除') " + SCOPE + " AND id IN (:ids)",
        scope(identity).addValue("ids", ids), rs -> { names.put(rs.getLong(1), rs.getString(2)); });
    return rows.stream().filter(row -> {
      row.setSupplierName(names.get(row.getSupplierId()));
      return row.getSupplierName() != null;
    }).toList();
  }

  @Override void checkAssignment(SupplierWarehouse existing, WarehouseRequest request) {
    if (!existing.getSupplierId().equals(request.supplierId())) {
      throw new FieldValidationException("supplierId", "编辑时不能修改所属供应商");
    }
  }

  @Override void validateFields(WarehouseRequest request, Map<String, String> errors, boolean writing) {
    if (request.supplierId() == null) {
      errors.put("supplierId", "请选择所属供应商");
      return;
    }
    // Serialize writes for the same owner with supplier changes and the two uniqueness checks.
    var matches = directory.queryForList("SELECT id " + SELECTABLE + " AND id=:id" + (writing ? " FOR UPDATE" : ""),
        scope(guard.identity()).addValue("id", request.supplierId()), Long.class);
    if (matches.isEmpty()) errors.put("supplierId", "所属供应商不可用，请重新选择");
  }

  @Override QueryWrapper<SupplierWarehouse> uniquenessScope(WarehouseRequest request) {
    return new QueryWrapper<SupplierWarehouse>().eq("supplier_id", request.supplierId());
  }
}
