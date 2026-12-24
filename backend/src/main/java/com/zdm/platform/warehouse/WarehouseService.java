package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WarehouseService {
  private static final String PREFIX = "supply-chain.warehouse-management.";
  private final WarehouseMapper mapper;
  private final PermissionGuard guard;
  private final CreatorNames creatorNames;

  public WarehouseService(WarehouseMapper mapper, PermissionGuard guard, CreatorNames creatorNames) {
    this.mapper = mapper;
    this.guard = guard;
    this.creatorNames = creatorNames;
  }

  private CurrentIdentity requireAccess() {
    CurrentIdentity identity = guard.identity();
    if (!"supply-chain".equals(identity.clientCode()) || identity.tenantId() != null
        || identity.storeId() != null || identity.accountId() == null) {
      throw new AccessDeniedException("仅供应链端可管理仓库");
    }
    guard.requirePermission(PREFIX + "view");
    DataScope.requireConfigured(identity);
    return identity;
  }

  public List<Warehouse> list() {
    CurrentIdentity identity = requireAccess();
    var query = Wrappers.<Warehouse>lambdaQuery()
        .eq(!DataScope.isAll(identity), Warehouse::getCreatedByAccountId, identity.accountId())
        .orderByDesc(Warehouse::getCreatedAt)
        .orderByDesc(Warehouse::getId);
    return creatorNames.attachAll(mapper.selectList(query));
  }

  @Transactional
  public Warehouse create(WarehouseRequest request) {
    CurrentIdentity identity = requireAccess();
    guard.requirePermission(PREFIX + "create");
    Warehouse row = request.toWarehouse();
    row.setStatus("enabled");
    row.setCreatedByAccountId(identity.accountId());
    try {
      mapper.insert(row);
    } catch (DuplicateKeyException exception) {
      throw new FieldValidationException("code", "仓库编号已存在", exception);
    }
    return creatorNames.attach(requireRow(row.getId()));
  }

  @Transactional
  public Warehouse update(Long id, WarehouseRequest request) {
    requireAccess();
    guard.requirePermission(PREFIX + "edit");
    requireRow(id);
    // Write only the profile so editing cannot overwrite a concurrent status change.
    Warehouse changes = request.toWarehouse();
    changes.setId(id);
    try {
      mapper.updateById(changes);
    } catch (DuplicateKeyException exception) {
      throw new FieldValidationException("code", "仓库编号已存在", exception);
    }
    return creatorNames.attach(requireRow(id));
  }

  public Warehouse checkStatus(Long id) {
    requireAccess();
    guard.requirePermission(PREFIX + "toggle-status");
    return requireRow(id);
  }

  @Transactional
  public Warehouse changeStatus(Long id, String status) {
    checkStatus(id);
    Warehouse changes = new Warehouse();
    changes.setId(id);
    changes.setStatus(status);
    mapper.updateById(changes);
    return creatorNames.attach(requireRow(id));
  }

  private Warehouse requireRow(Long id) {
    Warehouse row = mapper.selectById(id);
    if (row == null) throw new IllegalArgumentException("仓库不存在");
    guard.requireData(row);
    return row;
  }
}
