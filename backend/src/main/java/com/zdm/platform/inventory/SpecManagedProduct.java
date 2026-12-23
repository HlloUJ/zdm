package com.zdm.platform.inventory;

import com.baomidou.mybatisplus.annotation.FieldStrategy;
import com.baomidou.mybatisplus.annotation.TableField;
import com.fasterxml.jackson.annotation.JsonProperty;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;

/** Server-owned history and optimistic revisions shared by finished goods and accessories. */
public abstract class SpecManagedProduct extends ManagedCatalogProduct {
  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private boolean firstShelved;
  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private boolean supplySoldOut;
  @TableField(exist = false)
  private boolean oversellWithoutDetails;

  public abstract List<? extends CatalogSpecVariant> getVariants();

  void loadSupplyAvailability(boolean enabled) { oversellWithoutDetails = enabled; }

  @Override
  public String effectiveState(boolean supply) {
    if (!supply) { return super.effectiveState(false); }
    boolean available = !Integer.valueOf(0).equals(inventoryQuantity())
        || (getVariants() == null ? oversellWithoutDetails : SupplyAvailability.allowsOversell(getVariants()));
    return SupplyAvailability.state(getSourceStatus(), supplySoldOut, available);
  }

  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private long specRevision;
  @TableField(insertStrategy = FieldStrategy.NEVER, updateStrategy = FieldStrategy.NEVER)
  private long operationsSpecRevision;
  @TableField(exist = false)
  private Long expectedSpecRevision;
  @TableField(exist = false)
  private List<Long> removedSkuIds = List.of();
  @TableField(exist = false)
  private Map<Long, CatalogSpecImage> removedSpecImages = Map.of();
  @TableField(exist = false)
  private List<@Valid DeletedSpecDraft> deletedSpecDrafts = List.of();
  @TableField(exist = false)
  private List<CatalogSpecChanges.Task> specChanges = List.of();

  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public boolean isFirstShelved() { return firstShelved; }
  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public long getSpecRevision() { return specRevision; }
  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public long getOperationsSpecRevision() { return operationsSpecRevision; }
  void retainShelfHistory(boolean value) { firstShelved = value; }
  public Long getExpectedSpecRevision() { return expectedSpecRevision; }
  public void setExpectedSpecRevision(Long value) { expectedSpecRevision = value; }
  // Contains only photos edited before removing the SKU in this same save. Null means explicitly cleared.
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  public Map<Long, CatalogSpecImage> getRemovedSpecImages() { return removedSpecImages; }
  public void setRemovedSpecImages(Map<Long, CatalogSpecImage> value) {
    removedSpecImages = value == null ? Map.of() : value;
  }
  public List<Long> getRemovedSkuIds() { return removedSkuIds; }
  public void setRemovedSkuIds(List<Long> value) { removedSkuIds = value == null ? List.of() : List.copyOf(value); }
  @JsonProperty(access = JsonProperty.Access.WRITE_ONLY)
  public List<DeletedSpecDraft> getDeletedSpecDrafts() { return deletedSpecDrafts; }
  public void setDeletedSpecDrafts(List<DeletedSpecDraft> value) { deletedSpecDrafts = value == null ? List.of() : value; }
  @JsonProperty(access = JsonProperty.Access.READ_ONLY)
  public List<CatalogSpecChanges.Task> getSpecChanges() { return specChanges; }
  void presentSupplyChanges(List<CatalogSpecChanges.Task> value) {
    // Zero-stock products can still be edited on the supply side.
    specChanges = List.of("warehouse", "selling", "soldOut").contains(getSourceStatus()) ? List.copyOf(value) : List.of();
  }
  void presentChanges(List<CatalogSpecChanges.Task> value) {
    specChanges = List.of("warehouse", "selling").contains(effectiveState(false)) ? List.copyOf(value) : List.of();
  }
}
