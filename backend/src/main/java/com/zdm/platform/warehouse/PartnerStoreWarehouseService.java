package com.zdm.platform.warehouse;

import com.zdm.platform.account.CreatorNames;
import com.zdm.platform.security.PermissionGuard;
import com.zdm.platform.storeexit.StoreExitRecoveryState;
import com.zdm.platform.storeexit.StoreExitTargetService;
import java.util.List;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
public class PartnerStoreWarehouseService extends StoreWarehouseService<PartnerStoreWarehouse> {
  public PartnerStoreWarehouseService(PartnerStoreWarehouseMapper mapper, PermissionGuard guard,
      CreatorNames creatorNames, JdbcTemplate jdbc, StoreExitRecoveryState recovery, StoreExitTargetService targets) {
    super(mapper, guard, creatorNames, jdbc, recovery, targets, "supply-chain.warehouse-management.partner-store.",
        List.of("cityPartner"), "所属租户未启用或未开通城市合伙人业务");
  }

  @Override PartnerStoreWarehouse newRow() { return new PartnerStoreWarehouse(); }
}
