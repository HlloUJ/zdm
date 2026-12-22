package com.zdm.platform.inventory;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/** A newly drafted SKU that is already deleted when the supplier saves the product. */
public record DeletedSpecDraft(
    @Size(max = 200) String variantLabel,
    @Pattern(regexp = "single|layered") String displayMode,
    Map<String, @Size(max = 500) String> salesAttributes,
    @Size(max = 120) String material,
    @Size(max = 120) String lengthValue,
    @Size(max = 120) String color,
    @Size(max = 120) String sizeValue,
    @DecimalMin("0") @Digits(integer = 10, fraction = 2) BigDecimal costPrice,
    @Min(0) Integer stock,
    @Size(max = 3) List<String> dimensionKeys,
    List<Integer> peerVariantIndexes,
    List<Integer> firstGroupVariantIndexes,
    @Size(max = 3) Map<String, @Size(max = 80) String> specGroupIds,
    CatalogSpecImage specImage) {}
