package com.zdm.platform.warehouse;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record WarehouseRequest(
    @NotBlank(message = "请输入仓库名称") @Size(max = 80, message = "仓库名称不能超过80个字符") String name,
    @NotBlank(message = "请输入仓库编号") @Size(max = 40, message = "仓库编号不能超过40个字符") String code,
    @NotBlank(message = "请选择省市区") @Pattern(regexp = "[0-9]{6}", message = "请选择省市区") String regionCode,
    @NotBlank(message = "请选择省市区") @Size(max = 160, message = "请选择省市区") String region,
    @NotBlank(message = "请输入详细地址") @Size(max = 200, message = "详细地址不能超过200个字符") String detailAddress,
    @NotBlank(message = "请输入仓库负责人") @Size(max = 80, message = "仓库负责人不能超过80个字符") String manager,
    @NotBlank(message = "请输入联系电话") @Size(max = 40, message = "联系电话不能超过40个字符") String contactPhone,
    @Size(max = 200, message = "备注不能超过200个字符") String remark) {

  public Warehouse toWarehouse() {
    Warehouse row = new Warehouse();
    row.setName(name.strip());
    row.setCode(code.strip());
    row.setRegionCode(regionCode);
    row.setRegion(region.strip());
    row.setDetailAddress(detailAddress.strip());
    row.setManager(manager.strip());
    row.setContactPhone(contactPhone.strip());
    row.setRemark(remark == null ? "" : remark.strip());
    return row;
  }
}
