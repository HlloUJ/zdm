package com.zdm.platform.inventory;

import java.util.List;

public record AccessorySpecDimension(String key, String name, List<String> values,
    @com.fasterxml.jackson.annotation.JsonInclude(com.fasterxml.jackson.annotation.JsonInclude.Include.NON_NULL)
    Boolean withImage) implements CatalogSpecChanges.Dimension {
  public AccessorySpecDimension(String key, String name, List<String> values) {
    this(key, name, values, null);
  }

  public AccessorySpecDimension {
    values = values == null ? List.of() : List.copyOf(values);
  }
}
