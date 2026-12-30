package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;

@TableName("supplier_warehouses")
public class SupplierWarehouse extends Warehouse {
  private Long supplierId;
  @TableField(exist = false)
  private String supplierName;

  public Long getSupplierId() { return supplierId; }
  public void setSupplierId(Long supplierId) { this.supplierId = supplierId; }
  public String getSupplierName() { return supplierName; }
  public void setSupplierName(String supplierName) { this.supplierName = supplierName; }
}
