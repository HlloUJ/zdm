package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.TableField;

abstract class StoreWarehouse extends Warehouse {
  @TableField(updateStrategy = FieldStrategy.NEVER)
  private Long storeId;
  @TableField(exist = false)
  private String storeName;
  @TableField(exist = false)
  private Long tenantId;
  @TableField(exist = false)
  private String tenantName;

  public Long getStoreId() { return storeId; }
  public void setStoreId(Long storeId) { this.storeId = storeId; }
  public String getStoreName() { return storeName; }
  public void setStoreName(String storeName) { this.storeName = storeName; }
  public Long getTenantId() { return tenantId; }
  public void setTenantId(Long tenantId) { this.tenantId = tenantId; }
  public String getTenantName() { return tenantName; }
  public void setTenantName(String tenantName) { this.tenantName = tenantName; }
}
