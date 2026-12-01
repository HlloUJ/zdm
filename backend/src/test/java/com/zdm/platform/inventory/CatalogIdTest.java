package com.zdm.platform.inventory;

import static org.assertj.core.api.Assertions.*;
import com.zdm.platform.common.CatalogId;
import java.sql.SQLException;
import java.util.HashSet;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;

class CatalogIdTest {
  private static DuplicateKeyException duplicate(String key) {
    return new DuplicateKeyException("Duplicate",new SQLException("Duplicate entry 'x' for key 'table." + key + "'","23000",1062));
  }

  @Test void retriesOnlyPrimaryKeyConflictsAndNeverRetriesTheSameSuffixWithinOneCall() {
    var attempts = new HashSet<Long>();
    long start = System.currentTimeMillis()/60000;
    long id = CatalogId.FINISHED.insert(n -> {
      assertThat(attempts.add(n)).isTrue();
      if (attempts.size()<8) throw duplicate("PRIMARY");
    });
    assertThat(attempts).hasSize(8);
    assertThat(id/10000).isBetween(start,System.currentTimeMillis()/60000);
    assertThat(id/1000%10).isEqualTo(1);
    var calls = new AtomicInteger();
    var businessError = duplicate("uq_store_service_name");
    assertThatThrownBy(() -> CatalogId.SERVICE.insert(n -> { calls.incrementAndGet(); throw businessError; })).isSameAs(businessError);
    assertThat(calls).hasValue(1);
  }

  @Test void concurrentCallersRecoverFromCollisions() {
    var taken = ConcurrentHashMap.<Long>newKeySet();
    IntStream.range(0,200).parallel().forEach(i -> CatalogId.ACCESSORY_SKU.insert(candidate -> {
      if (!taken.add(candidate)) throw duplicate("PRIMARY");
    }));
    assertThat(taken).hasSize(200).allMatch(n -> n/1000%10 == 5);
  }
}
