package com.zdm.platform.inventory;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

interface CatalogSpecVariant {
  CatalogSpecImage getSpecImage();
  void setSpecImage(CatalogSpecImage image);
  boolean specImageSpecified();
  Long getId();
  void setId(Long id);
  Long getReactivatedFromSkuId();
  List<Long> getRemovalPeerSkuIds();
  String getVariantLabel();
  String getDisplayMode();
  Map<String,String> getSalesAttributes();
  Map<String,String> getSpecGroupIds();
  void setSpecGroupIds(Map<String,String> value);
  String getMaterial();
  String getLengthValue();
  String getColor();
  String getSizeValue();
  BigDecimal getCostPrice();
  Integer getStock();
  void setStock(Integer value);
  Boolean getAllowOversell();
  void setAllowOversell(Boolean value);
}
