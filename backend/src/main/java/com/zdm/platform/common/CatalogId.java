package com.zdm.platform.common;

import java.sql.SQLException;
import java.util.BitSet;
import java.util.concurrent.ThreadLocalRandom;
import java.util.function.LongConsumer;
import org.springframework.dao.DuplicateKeyException;

/** The same numeric identity is used by the database and by catalog users. */
public enum CatalogId {
  FINISHED(1), ACCESSORY(2), SERVICE(3), FINISHED_SKU(4), ACCESSORY_SKU(5), SLAB(6);

  private final int type;
  CatalogId(int type) { this.type = type; }

  public long insert(LongConsumer write) {
    BitSet attempted = new BitSet(1000);
    long minute = -1;
    while (true) {
      long now = System.currentTimeMillis();
      if (now / 60_000 != minute) {
        minute = now / 60_000;
        attempted.clear();
      }
      if (attempted.cardinality() == 1000) {
        try {
          Thread.sleep(60_000 - now % 60_000);
        } catch (InterruptedException e) {
          Thread.currentThread().interrupt();
          throw new IllegalStateException("商品发号被中断", e);
        }
        continue;
      }
      int suffix = ThreadLocalRandom.current().nextInt(1000);
      if (attempted.get(suffix)) {
        suffix = attempted.nextClearBit(suffix);
        if (suffix >= 1000) suffix = attempted.nextClearBit(0);
      }
      long id = minute * 10000 + type * 1000L + suffix;
      try {
        write.accept(id);
        return id;
      } catch (DuplicateKeyException e) {
        if (!primaryKeyConflict(e)) throw e;
        attempted.set(suffix);
      }
    }
  }

  private static boolean primaryKeyConflict(DuplicateKeyException error) {
    for (Throwable cause = error; cause != null; cause = cause.getCause()) {
      if (cause instanceof SQLException sql && sql.getErrorCode() == 1062) {
        String message = sql.getMessage();
        return message != null && (message.endsWith(".PRIMARY'") || message.endsWith("key 'PRIMARY'"));
      }
    }
    return false;
  }
}
