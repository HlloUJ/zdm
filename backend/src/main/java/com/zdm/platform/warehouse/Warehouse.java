package com.zdm.platform.warehouse;

import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.TableName;
import com.zdm.platform.account.NamedCreatorOwned;
import com.zdm.platform.common.BaseEntity;
import com.zdm.platform.security.CreatorOwned;

@TableName("supply_warehouses")
public class Warehouse extends BaseEntity implements CreatorOwned, NamedCreatorOwned {
  private String name;
  private String code;
  private String address;
  private String manager;
  private String contactPhone;
  private String remark;
  private Long createdByAccountId;

  @TableField(exist = false)
  private String createdByName;

  public String getName() { return name; }
  public void setName(String name) { this.name = name; }
  public String getCode() { return code; }
  public void setCode(String code) { this.code = code; }
  public String getAddress() { return address; }
  public void setAddress(String address) { this.address = address; }
  public String getManager() { return manager; }
  public void setManager(String manager) { this.manager = manager; }
  public String getContactPhone() { return contactPhone; }
  public void setContactPhone(String contactPhone) { this.contactPhone = contactPhone; }
  public String getRemark() { return remark; }
  public void setRemark(String remark) { this.remark = remark; }
  public Long getCreatedByAccountId() { return createdByAccountId; }
  public void setCreatedByAccountId(Long createdByAccountId) { this.createdByAccountId = createdByAccountId; }
  public String getCreatedByName() { return createdByName; }
  public void setCreatedByName(String createdByName) { this.createdByName = createdByName; }
}
