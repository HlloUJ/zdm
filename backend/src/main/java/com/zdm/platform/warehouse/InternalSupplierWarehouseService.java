package com.zdm.platform.warehouse;

import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitRecoveryState;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class InternalSupplierWarehouseService extends StoreWarehouseService<InternalSupplierWarehouse> {
  public InternalSupplierWarehouseService(InternalSupplierWarehouseMapper mapper, PermissionGuard guard,
      CreatorNames creatorNames, JdbcTemplate jdbc, StoreExitRecoveryState recovery, StoreExitTargetService targets) {
    super(mapper, guard, creatorNames, jdbc, recovery, targets, "supply-chain.warehouse-management.internal-supplier.",
        List.of("slabSupplier", "finishedSupplier", "factory"), "所属租户未启用或未开通对应供应商或工厂业务");
  }

  @Override InternalSupplierWarehouse newRow() { return new InternalSupplierWarehouse(); }
}
