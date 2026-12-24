package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.toolkit.Wrappers;
import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.common.FieldValidationException;
import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import com.zdm.platform.security.PermissionGuard;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.validation.Errors;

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

  private CurrentIdentity requireProfileAccess(Long id) {
    CurrentIdentity identity = requireAccess();
    guard.requirePermission(PREFIX + (id == null ? "create" : "edit"));
    if (id != null) requireRow(id);
    return identity;
  }

  @Transactional(readOnly = true)
  public void checkProfile(Long id, WarehouseRequest request, Errors fields) {
    requireProfileAccess(id);
    validateProfile(id, request, fields, false);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Warehouse create(WarehouseRequest request, Errors fields) {
    CurrentIdentity identity = requireProfileAccess(null);
    validateProfile(null, request, fields, true);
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

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public Warehouse update(Long id, WarehouseRequest request, Errors fields) {
    requireProfileAccess(id);
    validateProfile(id, request, fields, true);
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

  static final class InvalidProfile extends IllegalArgumentException {
    final Map<String, String> messages;

    InvalidProfile(Map<String, String> messages) {
      this.messages = messages;
    }
  }

  private void validateProfile(Long id, WarehouseRequest request, Errors fields, boolean writing) {
    var messages = new LinkedHashMap<String, String>();
    for (var error : fields.getFieldErrors()) {
      // The region label and code share a single cascader.
      String key = "region".equals(error.getField()) ? "regionCode" : error.getField();
      messages.putIfAbsent(key, error.getDefaultMessage());
    }
    if (writing && messages.isEmpty()) lockProfiles();
    if (!messages.containsKey("code") && mapper.exists(Wrappers.<Warehouse>lambdaQuery()
        .ne(id != null, Warehouse::getId, id).eq(Warehouse::getCode, request.code().strip()))) {
      messages.put("code", "仓库编号已存在");
    }
    if (!messages.containsKey("name") && mapper.exists(Wrappers.<Warehouse>lambdaQuery()
        .ne(id != null, Warehouse::getId, id).eq(Warehouse::getName, request.name().strip()))) {
      messages.put("name", "仓库名称已存在");
    }
    if (!messages.isEmpty()) throw new InvalidProfile(messages);
  }

  private void lockProfiles() {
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
