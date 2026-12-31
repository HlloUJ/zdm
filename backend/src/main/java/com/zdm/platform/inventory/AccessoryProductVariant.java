package com.zdm.platform.inventory;

import com.baomidou.mybatisplus.annotation.TableName;
import com.baomidou.mybatisplus.annotation.TableLogic;
import com.baomidou.mybatisplus.annotation.TableField;
import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.extension.handlers.JacksonTypeHandler;
import java.util.List;
import java.util.Map;
import java.util.LinkedHashMap;
import com.zdm.platform.common.BaseEntity;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;

@TableName(value = "accessory_product_variants", autoResultMap = true)
public class AccessoryProductVariant extends BaseEntity implements CatalogSpecVariant {
  @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private java.math.BigDecimal costPrice;
  public java.math.BigDecimal getCostPrice() { return costPrice; }
  public void setCostPrice(java.math.BigDecimal value) { costPrice = value; }
  private Long accessoryProductId;

  @TableLogic(value = "0", delval = "1")
  @com.fasterxml.jackson.annotation.JsonIgnore
  private Boolean specDeleted;

  @com.fasterxml.jackson.annotation.JsonIgnore
  private Long skuOrder;

  @TableField(exist = false)
  @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.WRITE_ONLY)
  private Long reactivatedFromSkuId;

  @TableField(exist = false)
  @com.fasterxml.jackson.annotation.JsonProperty(access = com.fasterxml.jackson.annotation.JsonProperty.Access.WRITE_ONLY)
  private List<Long> removalPeerSkuIds = List.of();

  public List<Long> getRemovalPeerSkuIds() { return removalPeerSkuIds; }
  public void setRemovalPeerSkuIds(List<Long> value) { removalPeerSkuIds = value == null ? List.of() : value; }
  public Long getReactivatedFromSkuId() { return reactivatedFromSkuId; }
  public void setReactivatedFromSkuId(Long value) { reactivatedFromSkuId = value; }
  public Long getSkuOrder() { return skuOrder; }
  public void setSkuOrder(Long value) { skuOrder = value; }

  @NotBlank
  private String variantLabel;

  @TableField(typeHandler = JacksonTypeHandler.class, updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private Map<String, String> salesAttributes;

  public Map<String, String> getSalesAttributes() {
    return salesAttributes == null ? null : new LinkedHashMap<>(salesAttributes);
  }
  public void setSalesAttributes(Map<String, String> salesAttributes) {
    this.salesAttributes = salesAttributes == null ? null : new LinkedHashMap<>(salesAttributes);
  }

  @TableField(typeHandler = JacksonTypeHandler.class, updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_EMPTY)
  private Map<String, String> specGroupIds;

  public Map<String, String> getSpecGroupIds() { return specGroupIds == null ? null : new LinkedHashMap<>(specGroupIds); }
  public void setSpecGroupIds(Map<String, String> value) { specGroupIds = value == null ? null : new LinkedHashMap<>(value); }

  @TableField(exist = false)
  private CatalogSpecImage specImage;
  @TableField(exist = false)
  private boolean specImageProvided;

  @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
  public CatalogSpecImage getSpecImage() { return specImage; }
  public void setSpecImage(CatalogSpecImage value) { specImage = value; specImageProvided = true; }
  public boolean specImageSpecified() { return specImageProvided; }

  private String displayMode;
  @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private String material;
  @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private String lengthValue;
  @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private String color;
  @TableField(updateStrategy = com.baomidou.mybatisplus.annotation.FieldStrategy.ALWAYS)
  private String sizeValue;

  @Min(0)
  private Integer stock;
  @com.fasterxml.jackson.annotation.JsonIgnore
  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private Boolean inventoryOpened;
  private Boolean allowOversell;

  public Boolean getAllowOversell() { return allowOversell; }
  public void setAllowOversell(Boolean value) { allowOversell = value; }

  public Long getAccessoryProductId() { return accessoryProductId; }
  public void setAccessoryProductId(Long accessoryProductId) { this.accessoryProductId = accessoryProductId; }
  public String getVariantLabel() { return variantLabel; }
  public void setVariantLabel(String variantLabel) { this.variantLabel = variantLabel; }
  public String getDisplayMode() { return displayMode; }
  public void setDisplayMode(String displayMode) { this.displayMode = displayMode; }
  public String getMaterial() { return material; }
  public void setMaterial(String material) { this.material = material; }
  public String getLengthValue() { return lengthValue; }
  public void setLengthValue(String lengthValue) { this.lengthValue = lengthValue; }
  public String getColor() { return color; }
  public void setColor(String color) { this.color = color; }
  public String getSizeValue() { return sizeValue; }
  public void setSizeValue(String sizeValue) { this.sizeValue = sizeValue; }
  public Integer getStock() { return Boolean.FALSE.equals(inventoryOpened) ? Integer.valueOf(0) : stock; }
  public void setStock(Integer stock) { this.stock = stock; }
}
