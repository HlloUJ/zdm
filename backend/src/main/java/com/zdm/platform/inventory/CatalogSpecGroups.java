package com.zdm.platform.inventory;

import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/** Resolves group membership for one supplier save. Group IDs never identify a SKU. */
final class CatalogSpecGroups {
  private CatalogSpecGroups() {}

  private record Choice(String dimension, String value) {}
  private record DraftGroup(String dimension, String token) {}
  private record Group(Choice choice, String id) {}

  static final class Write {
    private static final Pattern DRAFT = Pattern.compile("draft:[0-9]+");
    private final Map<String, Choice> existingGroups = new HashMap<>();
    private final Map<Choice, Set<String>> retainedGroups = new HashMap<>();
    private final Map<Choice, String> implicitGroups = new HashMap<>();
    private final Map<DraftGroup, Group> draftGroups = new HashMap<>();

    Write(List<? extends CatalogSpecChanges.Dimension> dimensions,
        Map<Long, ? extends CatalogSpecVariant> existing, List<? extends CatalogSpecVariant> submitted) {
      List<String> keys = dimensions == null ? List.of()
          : dimensions.stream().map(CatalogSpecChanges.Dimension::key).toList();
      existing.values().forEach(row -> groups(row).forEach((key, id) -> existingGroups.put(id, choice(row.getSalesAttributes(), key))));
      for (var row : submitted) {
        var prior = row.getId() == null ? null : existing.get(row.getId());
        for (String key : keys) {
          String id = retainedGroup(prior, row.getSalesAttributes(), key);
          if (id == null) continue;
          Choice value = choice(row.getSalesAttributes(), key);
          retainedGroups.computeIfAbsent(value, ignored -> new HashSet<>()).add(id);
          String token = groups(row).get(key);
          if (token != null && DRAFT.matcher(token).matches()) {
            var binding = new Group(value, id);
            var conflicting = draftGroups.putIfAbsent(new DraftGroup(key, token), binding);
            if (conflicting != null && !conflicting.equals(binding)) throw new IllegalArgumentException(CatalogSpecChanges.STALE);
          }
        }
      }
      for (var row : submitted) {
        Map<String, String> resolved = "layered".equals(row.getDisplayMode())
            ? resolve(keys, row.getSalesAttributes(), groups(row), row.getId() == null ? null : existing.get(row.getId()))
            : Map.of();
        row.setSpecGroupIds(resolved.isEmpty() ? null : resolved);
      }
    }

    Map<String, String> archivedDraft(DeletedSpecDraft draft, List<String> dimensions) {
      return draft.specGroupIds() == null ? Map.of()
          : resolve(dimensions, draft.salesAttributes(), draft.specGroupIds(), null);
    }

    private Map<String, String> resolve(List<String> keys, Map<String, String> attributes,
        Map<String, String> proposed, CatalogSpecVariant previous) {
      var resolved = new LinkedHashMap<String, String>();
      for (String key : keys) {
        Choice value = choice(attributes, key);
        if (value.value().isEmpty()) continue;
        String requested = proposed.get(key);
        String original = retainedGroup(previous, attributes, key);
        String id = original;
        if (requested != null && DRAFT.matcher(requested).matches()) {
          var draft = new DraftGroup(key, requested);
          var group = draftGroups.computeIfAbsent(draft, ignored ->
              new Group(value, original == null ? UUID.randomUUID().toString() : original));
          if (!group.choice().equals(value) || (original != null && !group.id().equals(original))) {
            throw new IllegalArgumentException(CatalogSpecChanges.STALE);
          }
          id = group.id();
        } else if (requested != null) {
          if (!value.equals(existingGroups.get(requested)) || (original != null && !requested.equals(original))) {
            throw new IllegalArgumentException(CatalogSpecChanges.STALE);
          }
          id = requested;
        } else if (id == null) {
          Set<String> retained = retainedGroups.getOrDefault(value, Set.of());
          id = retained.size() == 1 ? retained.iterator().next()
              : implicitGroups.computeIfAbsent(value, ignored -> UUID.randomUUID().toString());
        }
        resolved.put(key, id);
      }
      return resolved;
    }

    private static String retainedGroup(CatalogSpecVariant previous, Map<String, String> attributes, String key) {
      return previous != null && choice(attributes, key).equals(choice(previous.getSalesAttributes(), key))
          ? groups(previous).get(key) : null;
    }

    private static Map<String, String> groups(CatalogSpecVariant row) {
      return Objects.requireNonNullElse(row.getSpecGroupIds(), Map.of());
    }

    private static Choice choice(Map<String, String> attributes, String key) {
      return new Choice(key, attributes == null ? "" : Objects.toString(attributes.get(key), "").trim());
    }
  }
}
