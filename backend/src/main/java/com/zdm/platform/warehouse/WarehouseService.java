package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.util.List;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

@Service
public class WarehouseService {
  private static final String PREFIX = "supply-chain.warehouse-management.";
  private final WarehouseMapper mapper;
  private final PermissionGuard guard;
  private final CreatorNames creatorNames;
  private final JdbcTemplate jdbc;

  public WarehouseService(WarehouseMapper mapper, PermissionGuard guard, CreatorNames creatorNames, JdbcTemplate jdbc) {
    this.mapper = mapper;
    this.guard = guard;
    this.creatorNames = creatorNames;
    this.jdbc = jdbc;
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

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Warehouse create(WarehouseRequest request) {
    CurrentIdentity identity = requireAccess();
    guard.requirePermission(PREFIX + "create");
    Warehouse row = request.toWarehouse();
    checkUniqueProfile(row);
    row.setStatus("enabled");
    row.setCreatedByAccountId(identity.accountId());
    try {
      mapper.insert(row);
    } catch (DuplicateKeyException exception) {
      throw new FieldValidationException("code", "仓库编号已存在", exception);
    }
    return creatorNames.attach(requireRow(row.getId()));
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Warehouse update(Long id, WarehouseRequest request) {
    requireAccess();
    guard.requirePermission(PREFIX + "edit");
    requireRow(id);
    // Write only the profile so editing cannot overwrite a concurrent status change.
    Warehouse changes = request.toWarehouse();
    changes.setId(id);
    checkUniqueProfile(changes);
    try {
      mapper.updateById(changes);
    } catch (DuplicateKeyException exception) {
      throw new FieldValidationException("code", "仓库编号已存在", exception);
    }
    return creatorNames.attach(requireRow(id));
  }

  private void checkUniqueProfile(Warehouse row) {
    // Legacy names can repeat. Serialize profile writes until commit without altering those rows.
    // READ_COMMITTED makes a writer that waited here see the previous writer's commit.
    String key = jdbc.queryForObject("SELECT CONCAT('zdm:warehouse:', LEFT(DATABASE(), 50))", String.class);
    if (!Integer.valueOf(1).equals(jdbc.queryForObject("SELECT GET_LOCK(?, 5)", Integer.class, key))) {
      throw new OperationBlockedException("仓库资料正在更新，请稍后重试");
    }
    TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
      @Override
      public void afterCompletion(int status) {
        jdbc.queryForObject("SELECT RELEASE_LOCK(?)", Integer.class, key);
      }
    });
    Long id = row.getId();
    if (mapper.exists(Wrappers.<Warehouse>lambdaQuery().ne(id != null, Warehouse::getId, id)
        .eq(Warehouse::getCode, row.getCode()))) {
      throw new FieldValidationException("code", "仓库编号已存在");
    }
    if (mapper.exists(Wrappers.<Warehouse>lambdaQuery().ne(id != null, Warehouse::getId, id)
        .eq(Warehouse::getName, row.getName()))) {
      throw new FieldValidationException("name", "仓库名称已存在");
    }
  }

  public Warehouse checkDelete(Long id) {
    requireAccess();
    guard.requirePermission(PREFIX + "delete");
    return requireRow(id);
  }

  @Transactional
  public void delete(Long id) {
    checkDelete(id);
    try {
      if (mapper.deleteById(id) != 1) throw new OperationBlockedException("仓库不存在");
    } catch (DataIntegrityViolationException exception) {
      throw new OperationBlockedException("该仓库已被使用，无法删除");
    }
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
