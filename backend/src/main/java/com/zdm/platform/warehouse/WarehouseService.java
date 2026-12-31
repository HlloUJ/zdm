package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.core.conditions.query.QueryWrapper;
import com.baomidou.mybatisplus.core.mapper.BaseMapper;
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
class PlatformWarehouseService extends WarehouseService<Warehouse> {
  PlatformWarehouseService(WarehouseMapper mapper, PermissionGuard guard, CreatorNames creatorNames, JdbcTemplate jdbc) {
    super(mapper, guard, creatorNames, jdbc, "supply-chain.warehouse-management.");
  }

  @Override Warehouse newRow() { return new Warehouse(); }

  @Override void validateFields(WarehouseRequest request, Map<String, String> errors, boolean writing) {
    if (blank(request.name())) errors.putIfAbsent("name", "请输入仓库名称");
    if (blank(request.code())) errors.putIfAbsent("code", "请输入仓库编号");
    if (blank(request.manager())) errors.putIfAbsent("manager", "请输入仓库负责人");
    if (blank(request.contactPhone())) errors.putIfAbsent("contactPhone", "请输入联系电话");
    if (writing && errors.isEmpty()) lockProfiles();
  }
}

public abstract class WarehouseService<W extends Warehouse> {
  private final BaseMapper<W> mapper;
  protected final PermissionGuard guard;
  private final CreatorNames creatorNames;
  private final JdbcTemplate jdbc;
  private final String prefix;

  WarehouseService(BaseMapper<W> mapper, PermissionGuard guard, CreatorNames creatorNames, JdbcTemplate jdbc,
      String prefix) {
    this.prefix = prefix;
    this.mapper = mapper;
    this.guard = guard;
    this.creatorNames = creatorNames;
    this.jdbc = jdbc;
  }

  abstract W newRow();
  abstract void validateFields(WarehouseRequest request, Map<String, String> errors, boolean writing);

  static boolean blank(String value) { return value == null || value.isBlank(); }

  List<W> accessibleRows(List<W> rows, CurrentIdentity identity) { return rows; }

  QueryWrapper<W> uniquenessScope(WarehouseRequest request) { return new QueryWrapper<>(); }

  W profile(WarehouseRequest request) {
    W row = newRow();
    request.applyTo(row);
    return row;
  }

  protected CurrentIdentity requireAccess() {
    CurrentIdentity identity = guard.identity();
    if (!"supply-chain".equals(identity.clientCode()) || identity.tenantId() != null
        || identity.storeId() != null || identity.accountId() == null) {
      throw new AccessDeniedException("仅供应链端可管理仓库");
    }
    guard.requirePermission(prefix + "view");
    DataScope.requireConfigured(identity);
    return identity;
  }

  public List<W> list() {
    CurrentIdentity identity = requireAccess();
    var query = new QueryWrapper<W>()
        .eq(!DataScope.isAll(identity), "created_by_account_id", identity.accountId())
        .orderByDesc("created_at", "id");
    return creatorNames.attachAll(accessibleRows(mapper.selectList(query), identity));
  }

  void checkAssignment(W existing, WarehouseRequest request) {}

  private CurrentIdentity requireProfileAccess(Long id, WarehouseRequest request, boolean writing) {
    CurrentIdentity identity = requireAccess();
    guard.requirePermission(prefix + (id == null ? "create" : "edit"));
    if (id != null) checkAssignment(requireRow(id, writing), request);
    return identity;
  }

  @Transactional(readOnly = true)
  public void checkProfile(Long id, WarehouseRequest request, Errors fields) {
    requireProfileAccess(id, request, false);
    validateProfile(id, request, fields, false);
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public W create(WarehouseRequest request, Errors fields) {
    CurrentIdentity identity = requireProfileAccess(null, request, true);
    validateProfile(null, request, fields, true);
    W row = profile(request);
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
  public W update(Long id, WarehouseRequest request, Errors fields) {
    requireProfileAccess(id, request, true);
    validateProfile(id, request, fields, true);
    // Write only the profile so editing cannot overwrite a concurrent status change.
    W changes = profile(request);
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
    validateFields(request, messages, writing);
    // Do not probe uniqueness in an inaccessible or mismatched owner's directory.
    if (!messages.containsKey("supplierId") && !messages.containsKey("tenantId") && !messages.containsKey("storeId")) {
      if (!blank(request.code()) && !messages.containsKey("code") && mapper.exists(uniquenessScope(request)
          .ne(id != null, "id", id).eq("code", request.code().strip()))) {
        messages.put("code", "仓库编号已存在");
      }
      if (!blank(request.name()) && !messages.containsKey("name") && mapper.exists(uniquenessScope(request)
          .ne(id != null, "id", id).eq("name", request.name().strip()))) {
        messages.put("name", "仓库名称已存在");
      }
    }
    if (!messages.isEmpty()) throw new InvalidProfile(messages);
  }

  void lockProfiles() {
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

  private W requireOperation(Long id, String action, boolean writing) {
    requireAccess();
    guard.requirePermission(prefix + action);
    return requireRow(id, writing);
  }

  public W checkDelete(Long id) {
    return requireOperation(id, "delete", false);
  }

  @Transactional
  public void delete(Long id) {
    requireOperation(id, "delete", true);
    try {
      if (mapper.deleteById(id) != 1) throw new OperationBlockedException("仓库不存在");
    } catch (DataIntegrityViolationException exception) {
      throw new OperationBlockedException("该仓库已被使用，无法删除");
    }
  }

  public W checkStatus(Long id) {
    return requireOperation(id, "toggle-status", false);
  }

  @Transactional
  public W changeStatus(Long id, String status) {
    requireOperation(id, "toggle-status", true);
    W changes = newRow();
    changes.setId(id);
    changes.setStatus(status);
    mapper.updateById(changes);
    return creatorNames.attach(requireRow(id));
  }

  final W requireRow(Long id) {
    return requireRow(id, false);
  }

  W lockRow(Long id) {
    return mapper.selectOne(new QueryWrapper<W>().eq("id", id).last("FOR UPDATE"));
  }

  private W requireRow(Long id, boolean writing) {
    // Recheck ownership after taking the write lock in case a concurrent edit moved this row.
    W row = writing ? lockRow(id) : mapper.selectById(id);
    if (row == null) throw new IllegalArgumentException("仓库不存在");
    guard.requireData(row);
    if (accessibleRows(List.of(row), guard.identity()).isEmpty()) throw new AccessDeniedException("无权访问该仓库");
    return row;
  }
}
