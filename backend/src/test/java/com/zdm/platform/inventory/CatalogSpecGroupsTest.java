package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class CatalogSpecGroupsTest {
  private static final List<FinishedSpecDimension> DIMENSIONS = List.of(
      new FinishedSpecDimension("color", "颜色", List.of("黑色", "白色")),
      new FinishedSpecDimension("size", "尺寸", List.of("大号")));

  @Test
  void keepsOriginalIdsAndAssignsANewFirstGroupToARecreatedOption() {
    var old = variant(1L, "黑色", Map.of("color", "black-1", "size", "large-1"));
    var retained = variant(2L, "白色", Map.of("color", "white-1", "size", "large-1"));
    var fresh = variant(null, "黑色", Map.of("color", "draft:13", "size", "large-1"));
    var save = new CatalogSpecGroups.Write(DIMENSIONS, Map.of(1L, old, 2L, retained), List.of(retained, fresh));

    assertThat(retained.getSpecGroupIds()).containsEntry("color", "white-1").containsEntry("size", "large-1");
    assertThat(fresh.getSpecGroupIds()).containsEntry("size", "large-1");
    assertThat(fresh.getSpecGroupIds().get("color")).isNotEqualTo("black-1").doesNotStartWith("draft:");
    var draft = new DeletedSpecDraft("黑色 / 大号", "layered", fresh.getSalesAttributes(), null, null, null, null,
        null, null, List.of("color", "size"), List.of(), List.of(), Map.of("color", "draft:13", "size", "large-1"), null);
    assertThat(save.archivedDraft(draft, draft.dimensionKeys())).isEqualTo(fresh.getSpecGroupIds());
    assertThat(old.getSpecGroupIds()).containsEntry("color", "black-1");
  }

  @Test
  void rejectsUnknownGroupReferencesAndRetainsEmptyIdsForSingleSpecs() {
    var variant = variant(null, "黑色", Map.of("color", "unrelated-group"));
    assertThatThrownBy(() -> new CatalogSpecGroups.Write(DIMENSIONS, Map.of(), List.of(variant)))
        .isInstanceOf(IllegalArgumentException.class).hasMessage(CatalogSpecChanges.STALE);
    variant.setDisplayMode("single");
    new CatalogSpecGroups.Write(DIMENSIONS, Map.of(), List.of(variant));
    assertThat(variant.getSpecGroupIds()).isNull();
  }

  private static FinishedProductVariant variant(Long id, String color, Map<String, String> groupIds) {
    var variant = new FinishedProductVariant();
    variant.setId(id);
    variant.setDisplayMode("layered");
    variant.setSalesAttributes(Map.of("color", color, "size", "大号"));
    variant.setSpecGroupIds(groupIds);
    return variant;
  }
}
