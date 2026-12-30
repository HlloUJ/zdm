package com.zdm.platform.inventory;

import com.zdm.platform.common.OperationBlockedException;
import com.zdm.platform.security.CurrentIdentity;
import com.zdm.platform.security.DataScope;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

/** Directory keys are stable even when two custodians use the same warehouse name. */
@Component
class InventoryDirectory {
  record Site(String ref, String place, String custodian, String name, String address,
              String contact, String phone) {}
  record Party(String key, String name, String type) {}
  record Options(List<Site> sites, List<Party> parties) {
    Party provider(String key) {
      return parties.stream().filter(p -> p.key.equals(key)).findFirst()
          .orElseThrow(() -> new OperationBlockedException("供应商已不可用，请重新选择"));
    }

    Site destination(String ref) {
      return sites.stream().filter(site -> site.ref.equals(ref)).findFirst()
          .orElseThrow(() -> new OperationBlockedException("存储地点已不可用，请重新选择"));
    }
  }

  private final NamedParameterJdbcTemplate jdbc;

  InventoryDirectory(NamedParameterJdbcTemplate jdbc) {
    this.jdbc = jdbc;
  }

  Options load(CurrentIdentity identity) {
    var params = Map.of("allData", DataScope.isAll(identity), "owner", identity.accountId());
    String suppliers = """
        FROM suppliers p WHERE p.owner_scope='platform' AND p.owner_id=0 AND p.deleted_at IS NULL
          AND (:allData OR p.created_by_account_id=:owner)
        """;
    String tenants = """
        FROM tenants t JOIN tenant_businesses b ON b.tenant_id=t.id AND b.status='enabled'
        JOIN accounts a ON a.id=t.account_id
        """;
    String eligible = """
        WHERE t.status='enabled' AND b.business_type IN ('cityPartner','finishedSupplier','slabSupplier')
          AND (:allData OR t.created_by_account_id=:owner)
        """;
    var parties = jdbc.query("""
        SELECT CONCAT('supplier:',p.id) AS ref,p.name,'供应商' AS category
        """ + suppliers + """
        UNION ALL SELECT CONCAT('tenant:',b.id),a.display_name,
        CASE b.business_type WHEN 'cityPartner' THEN '城市合伙人门店'
          WHEN 'finishedSupplier' THEN '成品现货供应商' ELSE '大板供应商' END
        """ + tenants + eligible + " ORDER BY name,ref", params,
        (r, i) -> new Party(r.getString(1), r.getString(2), r.getString(3)));
    var sites = jdbc.query("""
        SELECT CONCAT('warehouse:',w.id) AS ref,'装点猫仓库' AS place,'' AS custodian,w.name,
          CONCAT_WS('',w.region,w.address) AS address,w.manager AS contact,w.contact_phone AS phone
        FROM supply_warehouses w WHERE w.status='enabled' AND (:allData OR w.created_by_account_id=:owner)
        UNION ALL
        SELECT CONCAT('supplier-warehouse:',w.id),'供应商',CONCAT('supplier:',p.id),
          COALESCE(NULLIF(w.name,''),NULLIF(w.code,''),p.name),
          CONCAT_WS('',w.region,w.address),w.manager,w.contact_phone
        FROM supplier_warehouses w JOIN suppliers p ON p.id=w.supplier_id
        WHERE w.status='enabled' AND p.status='enabled' AND p.owner_scope='platform' AND p.owner_id=0
          AND p.tenant_id IS NULL AND p.store_id IS NULL AND p.deleted_at IS NULL
          AND (:allData OR (w.created_by_account_id=:owner AND p.created_by_account_id=:owner))
        UNION ALL
        SELECT CONCAT('store:',s.id),IF(s.type='cityPartner','装点猫门店','供应商'),
          CONCAT('tenant:',b.id),s.name,COALESCE(NULLIF(s.address,''),CONCAT_WS('',s.region,s.detail_address)),
          COALESCE(s.manager,''),''
        """ + tenants + """
        JOIN stores s ON s.tenant_id=t.id AND s.type=b.business_type AND s.status='enabled'
        """ + eligible + """
          AND s.type IN ('cityPartner','finishedSupplier')
          AND (:allData OR s.created_by_account_id=:owner) ORDER BY name,ref
        """, params,
        (r, i) -> new Site(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
            r.getString(5), r.getString(6), r.getString(7)));
    return new Options(sites, parties);
  }
}
