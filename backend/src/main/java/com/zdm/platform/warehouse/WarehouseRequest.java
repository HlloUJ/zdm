package com.zdm.platform.warehouse;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record WarehouseRequest(
    @NotBlank(message = "请输入仓库名称") @Size(max = 80, message = "仓库名称不能超过80个字符") String name,
    @NotBlank(message = "请输入仓库编号") @Size(max = 40, message = "仓库编号不能超过40个字符") String code,
    @NotBlank(message = "请输入仓库地址") @Size(max = 200, message = "仓库地址不能超过200个字符") String address,
    @Size(max = 80, message = "仓库负责人不能超过80个字符") String manager,
    @Size(max = 40, message = "联系电话不能超过40个字符") String contactPhone,
    @Size(max = 100, message = "备注不能超过100个字符") String remark) {

  public Warehouse toWarehouse() {
    Warehouse row = new Warehouse();
    row.setName(name.strip());
    row.setCode(code.strip());
    row.setAddress(address.strip());
    row.setManager(manager == null ? "" : manager.strip());
    row.setContactPhone(contactPhone == null ? "" : contactPhone.strip());
    row.setRemark(remark == null ? "" : remark.strip());
    return row;
  }
}
