package com.zdm.platform.inventory;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

@Service
class CatalogRecyclePurge {
  private final TransactionTemplate transaction;

  CatalogRecyclePurge(PlatformTransactionManager manager) {
    transaction = new TransactionTemplate(manager);
    transaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
  }

  OperationsBatchShelfService.Result purge(List<Long> candidates, Consumer<Long> remove) {
    var failures = new ArrayList<OperationsBatchShelfService.Failure>();
    for (long id : candidates) {
      try {
        transaction.executeWithoutResult(status -> remove.accept(id));
      } catch (AccessDeniedException denied) {
        failures.add(new OperationsBatchShelfService.Failure(id, "NOT_ACCESSIBLE", "商品不存在或无权操作"));
      } catch (IllegalArgumentException blocked) {
        failures.add(new OperationsBatchShelfService.Failure(id, "VALIDATION_FAILED", blocked.getMessage()));
      } catch (RuntimeException error) {
        failures.add(new OperationsBatchShelfService.Failure(id, "EXECUTION_FAILED", "彻底删除失败，请稍后重试"));
      }
    }
    return new OperationsBatchShelfService.Result(candidates.size(), candidates.size()-failures.size(), failures.size(), failures);
  }
}
