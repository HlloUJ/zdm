package com.zdm.platform.inventory;

import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.TableField;
import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.zdm.platform.common.BaseEntity;
import java.util.List;

public abstract class ManagedCatalogProduct extends BaseEntity implements StateActivityAware {
  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private String soldOutSupplyState;
  @TableField(exist = false)
  private boolean supplyPresentation;

  @TableField(exist = false)
  private String pricingStatus;
  // Only pricing requests may change costs. Keys are SKU ids, or the slab id.
  @TableField(exist = false)
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  private java.util.Map<Long, java.math.BigDecimal> expectedCosts;

  public java.util.Map<Long, java.math.BigDecimal> getExpectedCosts() { return expectedCosts; }
  public void setExpectedCosts(java.util.Map<Long, java.math.BigDecimal> value) { expectedCosts = value; }

  @TableField(exist = false)
  private int pricedCount;

  void pricing(boolean complete, int count) {
    pricingStatus = complete ? "priced" : "pending";
    pricedCount = count;
  }
  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public String getPricingStatus() { return pricingStatus; }
  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public int getPricedCount() { return pricedCount; }

  protected abstract Integer inventoryQuantity();
  public abstract Long getSupplierId();
  public abstract void setSupplierName(String value);

  public String effectiveState(boolean supply) {
    if (Integer.valueOf(0).equals(inventoryQuantity())) { return "soldOut"; }
    return getSourceStatus();
  }
  void presentFor(String client) { supplyPresentation = "supply-chain".equals(client); }

  @JsonIgnore
  public String getSoldOutSupplyState() { return soldOutSupplyState; }
  public void setSoldOutSupplyState(String value) { soldOutSupplyState = value; }

  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public String getLocalStatus() { return getSourceStatus(); }

  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public String getEffectiveStatus() { return effectiveState(supplyPresentation); }

  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public List<ProductUpstreamState> getUpstreamStates() {
    if (supplyPresentation) { return List.of(); }
    String supply = Integer.valueOf(0).equals(inventoryQuantity()) ? soldOutSupplyState : getSourceStatus();
    return ProductUpstreamState.labels(supply, null);
  }
}
