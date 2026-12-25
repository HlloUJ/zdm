package com.zdm.platform.media;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** History references never change business ownership and do not duplicate originals. */
@Service
public class MediaHistoryService {
  @org.springframework.beans.factory.annotation.Autowired
  private StoreMediaBusinessFence storeFence;
  @org.springframework.beans.factory.annotation.Autowired
  private MediaPreviewReferenceService previewReferences;
  @org.springframework.beans.factory.annotation.Autowired
  private com.zdm.platform.security.CurrentIdentityProvider identities;
  private final JdbcTemplate jdbc;
  private final MediaAssetMapper assets;
  private final MediaStorageService storage;
  private final MediaRetentionService retention;

  public MediaHistoryService(JdbcTemplate jdbc, MediaAssetMapper assets, MediaStorageService storage, MediaRetentionService retention) {
    this.jdbc = jdbc;
    this.assets = assets;
    this.storage = storage;
    this.retention = retention;
  }

  @Transactional
  public void retain(String domain, Long logId, Map<String, Long> media) {
    Long ownerStore = com.zdm.platform.storeexit.StoreExitMediaDomains.isProductDomain(domain) ? identities.require().storeId() : null;
    storeFence.requireParent(domain, logId, ownerStore);
    media.entrySet().stream().filter(entry -> entry.getValue() != null)
        .sorted(Map.Entry.comparingByValue()).forEach(entry -> {
          MediaAsset asset = assets.selectByIdForUpdate(entry.getValue());
          if (asset == null) {
            return;
          }
          reference(asset, domain, logId, entry.getKey(), "HISTORY", ownerStore);
          if (asset.getHistoryPreviewMediaId() != null) {
            MediaAsset preview = assets.selectByIdForUpdate(asset.getHistoryPreviewMediaId());
            if (preview != null && !"deleted".equals(preview.getStatus())) {
              reference(preview, domain, logId, entry.getKey() + ":preview", "PREVIEW", ownerStore);
              jdbc.update("UPDATE media_assets SET unreferenced_since=NULL WHERE id=?", preview.getId());
            }
          }
          retention.released(asset.getId());
        });
  }

  private void reference(MediaAsset asset, String domain, Long id, String field, String kind, Long ownerStore) {
    jdbc.update("""
        INSERT INTO media_references
          (media_id,business_domain,business_id,field_key,owner_client_code,tenant_id,store_id,reference_kind)
        VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE media_id=VALUES(media_id)
        """, asset.getId(), domain, id, field, asset.getOwnerClientCode(), asset.getTenantId(), ownerStore != null ? ownerStore : asset.getStoreId(), kind);
  }

  public List<Long> deletedLogIds() {
    return jdbc.queryForList("""
        SELECT DISTINCT r.business_id FROM media_references r LEFT JOIN slab_operation_logs l ON l.id=r.business_id
        WHERE r.business_domain='SLAB_LOG' AND l.id IS NULL
        """, Long.class);
  }

  private static final List<Integer> VIDEO_RETRY_MINUTES = List.of(5, 30, 120);
  // A null deadline means stop only after a failed attempt.
  private static final String VIDEO_DUE = """
      (a.media_type <> 'video' OR a.history_preview_failures=0 OR a.history_preview_retry_at<=CURRENT_TIMESTAMP)
      """;

  public List<Long> pendingPreviews() {
    return jdbc.queryForList("""
        SELECT a.id FROM media_assets a WHERE __DUE__ AND (a.status <> 'deleted' OR (a.history_preview_state='ready'
          AND EXISTS (SELECT 1 FROM media_assets p WHERE p.id=a.history_preview_media_id AND p.status<>'deleted')))
          AND EXISTS (SELECT 1 FROM media_references r WHERE r.media_id=a.id AND r.reference_kind='HISTORY'
            AND __SCOPE__ AND (a.history_preview_state IS NULL OR a.history_preview_state <> 'ready'
              OR (EXISTS (SELECT 1 FROM media_assets p WHERE p.id=a.history_preview_media_id AND p.status<>'deleted')
                AND NOT EXISTS (SELECT 1 FROM media_references p WHERE p.media_id=a.history_preview_media_id
                  AND p.business_domain=r.business_domain AND p.business_id=r.business_id AND p.product_store_scope=r.product_store_scope
                  AND p.field_key=CONCAT(r.field_key,':preview') AND p.reference_kind='PREVIEW'))))
        ORDER BY a.updated_at, a.id LIMIT 100
        """.replace("__DUE__", VIDEO_DUE).replace("__SCOPE__", previewReferences.eligibleHistorySql()), Long.class);
  }

  @Transactional
  public void generatePreview(Long mediaId) {
    // Never take the media lock before the store root and its business parents.
    List<Long> references = previewReferences.lockHistoryReferences(mediaId);
    if (references.isEmpty()) { return; }
    MediaAsset source = assets.selectByIdForUpdate(mediaId);
    if (source == null) { return; }
    boolean reuse = "ready".equals(source.getHistoryPreviewState());
    if ("deleted".equals(source.getStatus()) && !reuse) { return; }
    boolean video = "video".equals(source.getMediaType());
    int failures = 0;
    MediaAsset preview;
    if (reuse) {
      preview = assets.selectByIdForUpdate(source.getHistoryPreviewMediaId());
      if (preview == null || "deleted".equals(preview.getStatus())) { return; }
    } else {
      List<String> covers = List.of();
      if (video) {
        // Recheck under the row lock: another worker may have already failed this candidate.
        List<Integer> due = jdbc.queryForList(
            "SELECT a.history_preview_failures FROM media_assets a WHERE a.id=? AND " + VIDEO_DUE + " FOR UPDATE",
            Integer.class, mediaId);
        if (due.isEmpty()) { return; }
        failures = due.getFirst();
        covers = jdbc.queryForList("""
            SELECT storage_key FROM media_assets WHERE derived_from_media_id=? AND media_type='image'
              AND status<>'deleted' ORDER BY id FOR UPDATE
            """, String.class, mediaId);
      }
      MediaStorageService.StoredMedia stored;
      try {
        stored = video ? storage.createVideoHistoryPreview(source.getStorageKey(), covers)
            : storage.createHistoryPreview(source.getStorageKey());
      } catch (RuntimeException exception) {
        recordFailure(source, exception, video, failures);
        return;
      }
      if (org.springframework.transaction.support.TransactionSynchronizationManager.isSynchronizationActive()) {
        org.springframework.transaction.support.TransactionSynchronizationManager.registerSynchronization(
            new org.springframework.transaction.support.TransactionSynchronization() {
              @Override
              public void afterCompletion(int status) {
                if (status == STATUS_ROLLED_BACK) { storage.delete(stored.storageKey()); }
              }
            });
      }
      preview = new MediaAsset();
      preview.setPublicId(stored.publicId());
      preview.setStorageKey(stored.storageKey());
      preview.setMediaType("image");
      preview.setMimeType(stored.mimeType());
      preview.setFileSize(stored.fileSize());
      String name = source.getOriginalName();
      String suffix = "-历史预览.jpg";
      if (name != null && name.codePointCount(0, name.length()) > 255 - suffix.length()) {
        name = name.substring(0, name.offsetByCodePoints(0, 255 - suffix.length()));
      }
      preview.setOriginalName(name + suffix);
      preview.setAccessLevel(source.getAccessLevel());
      preview.setOwnerClientCode(source.getOwnerClientCode());
      preview.setTenantId(source.getTenantId());
      preview.setStoreId(source.getStoreId());
      preview.setCreatedByAccountId(source.getCreatedByAccountId());
      preview.setStatus("active");
      preview.setUnreferencedSince(LocalDateTime.now());
    }
    // Keep the source lock and failure report, but never commit an orphan on a failed link.
    var transaction = org.springframework.transaction.interceptor.TransactionAspectSupport.currentTransactionStatus();
    Object point = transaction.createSavepoint();
    try {
      if (!reuse) { assets.insert(preview); }
      attachPreview(preview, mediaId, references);
    } catch (RuntimeException ex) {
      transaction.rollbackToSavepoint(point);
      if (!reuse) { storage.delete(preview.getStorageKey()); }
      recordFailure(source, ex, video && !reuse, failures);
      return;
    } finally {
      transaction.releaseSavepoint(point);
    }
    source.setHistoryPreviewMediaId(preview.getId());
    source.setHistoryPreviewState("ready");
    source.setHistoryPreviewError(null);
    if (video) { assets.resetVideoPreviewRetries(mediaId); }
    source.setUpdatedAt(LocalDateTime.now());
    assets.updateById(source);
  }

  private void attachPreview(MediaAsset preview, Long mediaId, List<Long> references) {
    List<Object> arguments = new java.util.ArrayList<>(); arguments.add(preview.getId()); arguments.add(mediaId); arguments.addAll(references);
    jdbc.update("""
        INSERT INTO media_references
          (media_id,business_domain,business_id,field_key,owner_client_code,tenant_id,store_id,reference_kind)
        SELECT ?,business_domain,business_id,CONCAT(field_key,':preview'),owner_client_code,tenant_id,store_id,'PREVIEW'
        FROM media_references WHERE media_id=? AND reference_kind='HISTORY' AND id IN (
        """ + String.join(",", java.util.Collections.nCopies(references.size(), "?"))
        + ") ON DUPLICATE KEY UPDATE media_id=VALUES(media_id)", arguments.toArray());
    if (retention.count(preview.getId(), "PREVIEW") > 0) {
      jdbc.update("UPDATE media_assets SET unreferenced_since=NULL WHERE id=?", preview.getId());
    } else { retention.released(preview.getId()); }
  }

  private void recordFailure(MediaAsset source, RuntimeException exception, boolean retryVideo, int failures) {
    if (!"ready".equals(source.getHistoryPreviewState())) { source.setHistoryPreviewState("failed"); }
    String message = exception.getMessage() == null ? "历史预览生成失败" : exception.getMessage();
    source.setHistoryPreviewError(message.substring(0, Math.min(500, message.length())));
    source.setUpdatedAt(LocalDateTime.now());
    assets.updateById(source);
    if (retryVideo) {
      Integer delay = failures < VIDEO_RETRY_MINUTES.size() ? VIDEO_RETRY_MINUTES.get(failures) : null;
      jdbc.update("""
          UPDATE media_assets SET history_preview_failures=?,
            history_preview_retry_at=TIMESTAMPADD(MINUTE, ?, CURRENT_TIMESTAMP)
          WHERE id=?
          """, failures + 1, delay, source.getId());
    }
  }

  @Transactional
  public void release(String domain, Long logId) {
    if (com.zdm.platform.storeexit.StoreExitMediaDomains.isProductDomain(domain))
      throw new IllegalArgumentException("释放门店商品媒体需要门店和商品");
    releaseReferences(domain, logId, 0L, " AND reference_kind IN ('HISTORY','PREVIEW')");
  }

  @Transactional
  public void releaseStoreProduct(String domain, long storeId, long productId) {
    if (!com.zdm.platform.storeexit.StoreExitMediaDomains.isProductDomain(domain))
      throw new IllegalArgumentException("商品媒体域无效");
    storeFence.requireParent(domain, productId, storeId);
    releaseReferences(domain, productId, storeId, "");
  }

  private void releaseReferences(String domain, long businessId, long scope, String kindFilter) {
    String where = " WHERE business_domain=? AND business_id=? AND product_store_scope=?" + kindFilter;
    List<Long> ids = jdbc.queryForList("SELECT media_id FROM media_references" + where, Long.class, domain, businessId, scope);
    ids.stream().distinct().sorted().forEach(assets::selectByIdForUpdate);
    jdbc.update("DELETE FROM media_references" + where, domain, businessId, scope);
    ids.forEach(retention::released);
  }

  public Map<String, Object> view(Long mediaId, String expectedType) {
    Map<String, Object> result = new LinkedHashMap<>();
    MediaAsset original = assets.selectById(mediaId);
    result.put("mediaType", expectedType);
    result.put("available", false);
    if (original == null) { result.put("message", "历史媒体已不可用"); return result; }
    boolean deleted = "deleted".equals(original.getStatus());
    if (!deleted && storage.load(original.getStorageKey()).exists()) {
      result.put("available", true);
      result.put("url", "/api/open/media/" + original.getPublicId());
      result.put("mimeType", original.getMimeType());
    } else if (deleted && original.getHistoryPreviewMediaId() != null) {
      MediaAsset preview = assets.selectById(original.getHistoryPreviewMediaId());
      if (preview != null && !"deleted".equals(preview.getStatus()) && storage.load(preview.getStorageKey()).exists()) {
        result.put("available", true);
        result.put("url", "/api/open/media/" + preview.getPublicId());
        result.put("mediaType", "image");
        result.put("mimeType", preview.getMimeType());
        result.put("previewOnly", true);
        result.put("message", "video".equals(original.getMediaType()) ? "历史视频已过保留期" : "原图已过保留期，当前展示历史预览图");
      }
    }
    if (!Boolean.TRUE.equals(result.get("available"))) {
      result.put("message", deleted ? "历史媒体已不可用" : "媒体暂不可用");
    }
    result.put("originalName", original.getOriginalName());
    return result;
  }
}
