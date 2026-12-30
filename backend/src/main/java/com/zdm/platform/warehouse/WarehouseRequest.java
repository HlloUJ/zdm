package com.zdm.platform.warehouse;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record WarehouseRequest(
    @Size(max = 80, message = "仓库名称不能超过80个字符") String name,
    @Size(max = 40, message = "仓库编号不能超过40个字符") String code,
    @NotBlank(message = "请选择省市区") @Pattern(regexp = "[0-9]{6}", message = "请选择省市区") String regionCode,
    @NotBlank(message = "请选择省市区") @Size(max = 160, message = "请选择省市区") String region,
    @NotBlank(message = "请输入详细地址") @Size(max = 200, message = "详细地址不能超过200个字符") String detailAddress,
    @Size(max = 80, message = "仓库负责人不能超过80个字符") String manager,
    @Size(max = 40, message = "联系电话不能超过40个字符") String contactPhone,
    @Size(max = 200, message = "备注不能超过200个字符") String remark,
    Long supplierId,
    Long tenantId,
    Long storeId) {

  public WarehouseRequest {
    if (detailAddress != null) {
      detailAddress = detailAddress.replaceAll("[\\p{IsWhite_Space}\\uFEFF]+", "");
    }
  }

  private static String clean(String value) {
    return value == null ? "" : value.strip();
  }

  void applyTo(Warehouse row) {
    row.setName(clean(name));
    row.setCode(clean(code));
    row.setRegionCode(regionCode);
    row.setRegion(region.strip());
    row.setDetailAddress(detailAddress);
    row.setManager(clean(manager));
    row.setContactPhone(clean(contactPhone));
    row.setRemark(clean(remark));
  }
}
