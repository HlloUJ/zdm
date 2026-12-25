<template>
  <div class="admin-layout">
    <AdminTopNav />

    <div class="admin-shell">
      <AdminSideMenu />

      <main class="page" :class="{ 'zdm-admin-responsive-page': pricing }">
        <PricingSheet
          v-if="pricing && slabTabs.length"
          v-model:selected="selectedKeys"
          :products="tableData"
          :levels="sheetLevels"
          :guide-rate="guidePriceSettingCoefficient"
          :hidden="productDialogVisible"
          :loading="contentLoading || preparation.indicator.value"
          :busy="loading || saving || preparation.pending.value || batchPriceVisible"
          :can-view="canViewSlab"
          :can-edit="canEditSlab"
          :can-batch="canBatchSlab"
          :save-product="pricingApi.save"
          @saved="upsertSlabItem"
          @price="openProductEditor"
          @batch="handleBatchAction('batchPrice')"
        />
        <AdminListLayout v-if="!pricing" v-show="!productDialogVisible" class="slab-list-layout">
          <template #toolbar>
            <div class="list-controls">
              <t-tabs v-if="showSlabTabRail" v-model="activeTab" class="status-tabs" @change="handleTabChange">
                <t-tab-panel v-for="tab in slabTabs" :key="tab.value" :value="tab.value" :label="tabLabel(tab)" />
              </t-tabs>

              <t-form class="zdm-admin-filter-form zdm-standard-query" label-width="80px" :data="currentFilter" colon>
                <div class="filter-row">
                  <div class="filter-fields">
                    <t-form-item label="大板" class="slab-keyword-filter">
                      <t-input
                        v-model="currentFilter.keyword"
                        clearable
                        data-query-search-scope="大板名称/ID/编号"
                        placeholder="请输入大板名称/ID/编号"
                      />
                    </t-form-item>
                    <t-form-item label="荒料编号">
                      <t-input
                        v-model="currentFilter.blockNo"
                        clearable
                        placeholder="请输入荒料编号"
                        @enter="handleSearch"
                      />
                    </t-form-item>
                    <t-form-item label="品种">
                      <t-select v-model="currentFilter.variety" clearable filterable placeholder="请选择品种">
                        <t-option v-for="item in varietyOptions" :key="item" :label="item" :value="item" />
                      </t-select>
                    </t-form-item>
                    <t-form-item label="产地">
                      <t-select v-model="currentFilter.origin" clearable filterable placeholder="请选择产地">
                        <t-option v-for="item in originOptions" :key="item" :label="item" :value="item" />
                      </t-select>
                    </t-form-item>
                    <t-form-item label="纹理">
                      <t-select v-model="currentFilter.texture" clearable filterable placeholder="请选择纹理">
                        <t-option v-for="item in textureFilterOptions" :key="item" :label="item" :value="item" />
                      </t-select>
                    </t-form-item>
                    <t-form-item label="色系">
                      <t-cascader
                        v-model="currentFilter.color"
                        :options="colorFilterCascaderOptions"
                        :show-all-levels="false"
                        :check-strictly="false"
                        clearable
                        filterable
                        placeholder="请选择色系"
                        trigger="hover"
                        value-mode="onlyLeaf"
                        value-type="single"
                      />
                    </t-form-item>
                    <t-form-item label="等级" class="grade-filter">
                      <t-select v-model="currentFilter.grade" clearable filterable placeholder="请选择等级">
                        <t-option
                          v-for="item in gradeFilterOptions"
                          :key="item.value"
                          :label="item.label"
                          :value="item.value"
                        />
                      </t-select>
                    </t-form-item>
                    <t-form-item label="供应商" class="supplier-filter supplier-filter--aligned">
                      <t-select v-model="currentFilter.supplier" clearable filterable placeholder="请选择供应商">
                        <t-option
                          v-for="item in supplierFilterOptions"
                          :key="item.id"
                          :label="item.name"
                          :value="item.name"
                        />
                      </t-select>
                    </t-form-item>
                  <t-form-item v-if="pricing" label="商品状态">
                      <t-select v-model="currentFilter.productStatus" clearable placeholder="请选择商品状态">
                        <t-option value="" label="全部" />
                        <t-option value="warehouse" label="仓库中" />
                        <t-option value="selling" label="已上架" />
                      </t-select>
                    </t-form-item>
                  </div>
                  <div class="filter-actions">
                    <t-button :theme="buttonTheme('search')" @click="handleSearch">
                      <template #icon><t-icon name="search" /></template>
                      查询
                    </t-button>
                    <t-button
                      class="reset-filter-button"
                      :theme="buttonTheme('reset')"
                      variant="base"
                      @click="handleReset"
                    >
                      <template #icon><t-icon name="refresh" /></template>
                      重置
                    </t-button>
                  </div>
                </div>
              </t-form>

              <AdminListToolbar
                :has-actions="batchButtons.length > 0"
                :selected-count="selectedKeys.length"
                :has-batch-actions="hasBatchActions"
                :has-auxiliary="canViewOperationLogs"
                ><t-button
                  v-for="button in batchButtons"
                  :key="button.action"
                  :theme="buttonTheme(buttonFunctionFor('stock', button.action === 'batchPrice' ? 'price' : button.action))"
                  :class="button.className"
                  :disabled="saving || (!selectedKeys.length)"
                  @click="handleBatchAction(button.action)"
                >
                  <template #icon>
                    <t-icon :name="button.icon" />
                  </template>
                  {{ button.label }} </t-button
                ><template #auxiliary
                  ><t-button
                    v-if="canViewOperationLogs"
                    :theme="buttonTheme('logs')"
                    variant="outline"
                    @click="openOperationLogDrawer"
                    >操作日志</t-button
                  ></template
                ></AdminListToolbar
              >
            </div>
          </template>
          <template #table>

              <SlabRowWarnings :rows="pageData" :errors="shelfErrors" @close="(id) => delete shelfErrors[id]">
                <t-table
                  :row-attributes="({ row }: { row: SlabItem }) => shelfErrors[row.id] ? { 'data-shelf-error-id': row.id } : {}"
                  row-key="id"
                  :data="pageData"
                  :columns="columns"
                  :sort="tableSort"
                  :sort-icon="stateActivitySortIcon"
                  :loading="contentLoading || preparation.indicator.value || itemIndicator"
                  hover
                  table-layout="fixed"
                  @sort-change="onTimeSortChange"
                >
                  <template #selectTitle>
                    <t-checkbox
                      :checked="pageAllSelected"
                      :indeterminate="pagePartiallySelected"
                      @change="toggleCurrentPage"
                    />
                  </template>
                  <template #select="{ row }">
                    <t-checkbox
                      :checked="selectedKeySet.has(row.id)"
                      @change="(checked: boolean) => toggleRow(row.id, checked)"
                    />
                  </template>
                  <template #image="{ row }">
                    <div class="slab-image">
                      <img
                        v-if="row.image"
                        :src="row.image"
                        :alt="row.name"
                        :aria-label="`预览${row.name}主图`"
                        role="button"
                        tabindex="0"
                        @click="openTableImage(row)"
                        @keydown.enter="openTableImage(row)"
                      />
                      <img v-else src="@/pages/store-services/default-image.png" draggable="false" class="slab-image-placeholder" alt="暂无主图" />
                    </div>
                  </template>
                  <template #slab="{ row }">
                    <ProductListIdentity
                      :name="row.name"
                      :product-id="row.id"
                      :status="pricing || activeTab === 'all' ? row.status : undefined"
                      :upstream-states="[]"
                      :slab-code="row.code ?? ''"
                    />
                  </template>
                  <template #blockNo="{ row }">{{ row.blockNo || '-' }}</template>
                  <template #tenant="{ row }">
                    <div class="tenant-cell">
                      <span>{{ row.tenant }}</span>
                      <span class="store-text">{{ row.store }}</span>
                    </div>
                  </template>
                  <template #warehouseEntry="{ row }"
                    ><WarehouseEntryInformation
                      class="off-shelf-reason-cell"
                      :entry="row"
                      :tooltip-disabled="offShelfHistoryVisible"
                    >
                      <t-tooltip
                        v-if="row.warehouseEntryType === 'offShelf' && row.offShelfRecords.length"
                        v-model:visible="offShelfHistoryTooltips[row.id]"
                        content="查看历史下架原因"
                        :disabled="offShelfHistoryVisible"
                      >
                        <t-button
                          :theme="buttonTheme('off-shelf-history')"
                          class="off-shelf-history-trigger"
                          variant="text"
                          shape="square"
                          size="small"
                          aria-label="查看历史下架原因"
                          @click="openOffShelfHistory(row)"
                          ><template #icon><t-icon name="browse" /></template
                        ></t-button>
                      </t-tooltip> </WarehouseEntryInformation
                  ></template>
                  <template #createdAt="{ row }">{{ formatDateTime(row.createdAt) }}</template>
                  <template #stateOperatorName="{ row }"
                    ><span>{{ row.stateOperatorName || '历史记录未记录' }}</span></template
                  >
                  <template #stateOperatedAt="{ row }">{{
                    row.stateOperatedAt ? formatDateTime(row.stateOperatedAt) : '历史记录未记录'
                  }}</template>
                  <template #operation="{ row }">
                    <div class="table-actions">
                      <t-link
                        v-for="action in rowActions(row)"
                        :key="action.action"
                        :theme="buttonTheme(buttonFunctionFor('stock', action.action))"
                        hover="color"
                        :disabled="operations.pending(`${action.action}:${row.id}`)"
                        @click="handleRowAction(action.action, row)"
                      ><template #prefix-icon>
                        <span class="row-loading-slot">
                          <t-loading v-if="operations.checkingIndicator(`${action.action}:${row.id}`)" size="small" />
                        </span>
                      </template>
                        {{ action.label }}
                      </t-link>
                    </div>
                  </template>
                </t-table>
              </SlabRowWarnings>

          </template>
          <template #pagination>
            <AdminPagination
              v-model:current="currentPagination.current"
              v-model:page-size="currentPagination.pageSize"
              :total="paginationTotal"
              :page-size-options="pageSizeOptions"
            />
          </template>
        </AdminListLayout>
        <SlabProductFormLayout
          ref="productLayoutRef"
          v-model:visible="productDialogVisible"
          v-model:active-section="productTab"
          mode="edit"
          title="大板定价"
          :loading="saving"
          @confirm="handleProductSubmit"
          @close="closeProductDialog"
        >
          <template #images>
            <t-space size="small" break-line align="start">
              <AdminMediaUpload
                v-for="item in uploadItems"
                :key="item.key"
                v-model="uploadPreviews[item.key]"
                :title="item.title"
                label="点击上传"
                :required="false"
                :accept="item.accept"
                :media-type="item.key === 'video' ? 'video' : 'image'"
                disabled
                :upload="rejectReadonlyUpload"
                @preview="openUploadPreview(item)"
              />
            </t-space>
          </template>
          <template #base>
            <t-descriptions bordered :column="3">
              <t-descriptions-item label="品种">{{ productForm.variety || '-' }}</t-descriptions-item>
              <t-descriptions-item label="产地">{{ productForm.origin || '-' }}</t-descriptions-item>
              <t-descriptions-item label="纹理">{{
                publishOptionLabel(publishOptions.textures, productForm.textureId)
              }}</t-descriptions-item>
              <t-descriptions-item label="色系">{{
                publishOptionLabel(colorOptions, productForm.colorId)
              }}</t-descriptions-item>
              <t-descriptions-item label="等级">{{ gradeLabelById(productForm.gradeId) }}</t-descriptions-item>
            </t-descriptions>
            <div class="section-title">尺寸（mm）</div>
            <t-descriptions bordered :column="3">
              <t-descriptions-item label="长">{{ productForm.length || '-' }}</t-descriptions-item>
              <t-descriptions-item label="宽">{{ productForm.width || '-' }}</t-descriptions-item>
              <t-descriptions-item label="高">{{ productForm.height || '-' }}</t-descriptions-item>
              <t-descriptions-item label="面积">{{
                productAreaSquareMeter == null ? '-' : `${productAreaSquareMeter.toFixed(2)} ㎡`
              }}</t-descriptions-item>
              <t-descriptions-item label="±误差">{{ productForm.tolerance || '-' }}</t-descriptions-item>
            </t-descriptions>
            <div class="section-title">扣角（mm）</div>
            <t-descriptions bordered :column="3">
              <t-descriptions-item v-for="item in cornerFields" :key="item.key" :label="item.label">{{
                productForm[item.key] || '-'
              }}</t-descriptions-item>
            </t-descriptions>
          </template>
          <template #sales>
            <t-form
              ref="salesFormRef"
              :class="{ 'publish-sales-form': productDialogVisible }"
              :data="productForm"
              :rules="salesRules"
              label-width="100px"
              colon
            >
              <t-descriptions class="ops-slab-summary" bordered :column="3">
                <t-descriptions-item label="供应商">{{ productForm.supplier || '-' }}</t-descriptions-item>
                <t-descriptions-item label="荒料编号">{{ productForm.blockNo || '-' }}</t-descriptions-item>
                <t-descriptions-item label="大板编号">{{ productForm.sku || '-' }}</t-descriptions-item>
              </t-descriptions>
              <div class="section-title">价格设置</div>
              <div :key="productPriceSession" class="price-editor">
                <div class="price-editor__head">
                  <span>价格层级</span>
                  <span><span class="price-required-star">*</span>价格系数</span>
                  <span><span class="price-required-star">*</span>价格</span>
                  <span />
                </div>
                <div class="price-editor__row">
                  <span>成本价（基准）</span>
                  <span>—</span>
                  <span>{{
                    productForm.cost ? formatRatio(toNumber(productForm.cost)) : '-'
                  }}</span>
                  <span />
                </div>
                <div class="price-editor__row">
                  <span>指导价</span>
                  <SpecPriceInput
                    v-model="productForm.guideRatio"
                    :approximate="approximateRate(productForm.cost, productForm.guideRatio, productForm.guidePrice)"
                    :server-error="productErrors.field('guidePriceCoefficient').tips"
                    label="系数"
                    placeholder="请输入系数"
                    :submitted="productPriceSubmitted"
                    @change="handleGuideRatioChange"
                    @commit="productForm.guidePriceSource = 'manual'"
                  />
                  <SpecPriceInput
                    v-model="productForm.guidePrice"
                    :server-error="productErrors.field('guidePrice').tips"
                    label="价格"
                    placeholder="请输入价格"
                    :submitted="productPriceSubmitted"
                    @change="handleGuidePriceChange"
                    @commit="productForm.guidePriceSource = 'manual'"
                  />
                  <PriceSourceToggle
                    :source="productForm.guidePriceSource"
                    :available="guidePriceSettingCoefficient != null"
                    :readonly="saving"
                    @toggle="toggleGuidePriceSource"
                  />
                </div>
                <div v-for="item in partnerPriceRows" :key="item.id" class="price-editor__row">
                  <span>{{ item.label }}</span>
                  <SpecPriceInput
                    v-model="productForm.markupPrices[item.id].ratio"
                    :approximate="approximateRate(productForm.cost, productForm.markupPrices[item.id].ratio, productForm.markupPrices[item.id].price)"
                    :server-error="productErrors.field(`markupPrices.${item.id}.priceCoefficient`).tips"
                    label="系数"
                    placeholder="请输入系数"
                    :submitted="productPriceSubmitted"
                    @change="handlePartnerRatioChange(item.id)"
                    @commit="markProductPriceManual(item.id)"
                  />
                  <SpecPriceInput
                    v-model="productForm.markupPrices[item.id].price"
                    :server-error="productErrors.field(`markupPrices.${item.id}.price`).tips"
                    label="价格"
                    placeholder="请输入价格"
                    :submitted="productPriceSubmitted"
                    @change="handlePartnerPriceChange(item.id)"
                    @commit="markProductPriceManual(item.id)"
                  />
                  <PriceSourceToggle
                    :source="productForm.markupPrices[item.id]?.priceSource"
                    :available="hasActivePriceConfiguration(item.id)"
                    :readonly="saving"
                    @toggle="toggleProductPriceSource(item.id)"
                  />
                </div>
              </div>
            </t-form>
          </template>
        </SlabProductFormLayout>
      </main>
    </div>

    <t-drawer
      :visible="detailDrawerVisible || detailIndicator"
      header="大板详情"
      placement="right"
      size="min(1240px, 100%)"
      :footer="false"
      @close="closeDetailDrawer"
    >
      <t-loading v-if="detailIndicator" />
      <t-space v-else-if="detailDrawerRow" direction="vertical" size="large" class="slab-detail-drawer">

        <t-card class="slab-detail-section" title="图文描述">
          <div class="slab-detail-media-grid">
            <button
              v-for="media in detailMediaItems"
              :key="media.label"
              class="slab-detail-media"
              type="button"
              :disabled="!media.url"
              @click="openMediaPreview(media)"
            >
              <img v-if="media.url && media.type === 'image'" :src="media.url" :alt="media.label" />
              <img v-else-if="media.url && media.coverUrl" :src="media.coverUrl" :alt="`${media.label}封面`" />
              <span v-else-if="media.url" class="slab-detail-media-placeholder">点击查看{{ media.label }}</span>
              <img v-else-if="media.type === 'image'" src="@/pages/store-services/default-image.png" draggable="false" :alt="'暂无' + media.label" />
              <span v-else class="slab-detail-media-placeholder">暂无{{ media.label }}</span>
              <span class="slab-detail-media-label">{{ media.label }}</span>
            </button>
          </div>
        </t-card>

        <t-card class="slab-detail-section" title="基础信息">
          <t-descriptions bordered :column="3">
            <t-descriptions-item label="大板名称" :span="2">{{ detailDrawerRow.name }}</t-descriptions-item>
            <t-descriptions-item label="ID">
              {{ detailDrawerRow.id }}<ProductIdCopy kind="商品" :value="detailDrawerRow.id" />
            </t-descriptions-item>
            <t-descriptions-item label="品种">{{ detailDrawerRow.variety }}</t-descriptions-item>
            <t-descriptions-item label="产地">{{ detailDrawerRow.origin }}</t-descriptions-item>
            <t-descriptions-item label="纹理">{{ detailDrawerRow.texture }}</t-descriptions-item>
            <t-descriptions-item label="色系">{{ detailDrawerRow.color }}</t-descriptions-item>
            <t-descriptions-item label="等级">{{ detailDrawerRow.grade }}</t-descriptions-item>
            <t-descriptions-item label="长（mm）">{{ detailDrawerRow.lengthMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="宽（mm）">{{ detailDrawerRow.widthMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="高（mm）">{{ detailDrawerRow.thicknessMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="面积（㎡）">{{ detailDrawerRow.areaSquareMeter ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="±误差（mm）">{{ detailDrawerRow.toleranceMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="扣角1长（mm）">{{
              detailDrawerRow.corner1LengthMm ?? '-'
            }}</t-descriptions-item>
            <t-descriptions-item label="扣角1宽（mm）">{{ detailDrawerRow.corner1WidthMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="扣角2长（mm）">{{
              detailDrawerRow.corner2LengthMm ?? '-'
            }}</t-descriptions-item>
            <t-descriptions-item label="扣角2宽（mm）">{{ detailDrawerRow.corner2WidthMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="扣角3长（mm）">{{
              detailDrawerRow.corner3LengthMm ?? '-'
            }}</t-descriptions-item>
            <t-descriptions-item label="扣角3宽（mm）">{{ detailDrawerRow.corner3WidthMm ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="扣角4长（mm）">{{
              detailDrawerRow.corner4LengthMm ?? '-'
            }}</t-descriptions-item>
            <t-descriptions-item label="扣角4宽（mm）">{{ detailDrawerRow.corner4WidthMm ?? '-' }}</t-descriptions-item>
          </t-descriptions>
        </t-card>

        <t-card class="slab-detail-section" title="销售信息">
          <t-descriptions bordered :column="3">
            <t-descriptions-item label="成本价">{{
              detailPriceRows.find((row) => row.label === '成本价')?.price ?? '-'
            }}</t-descriptions-item>
            <t-descriptions-item label="供应商">{{ detailDrawerRow.tenant }}</t-descriptions-item>
            <t-descriptions-item label="库存">{{ detailDrawerRow.stock ?? '-' }}</t-descriptions-item>
            <t-descriptions-item label="大板编号" :span="3">{{ detailDrawerRow.code }}</t-descriptions-item>
          </t-descriptions>
          <t-table
            class="detail-price-table"
            row-key="label"
            :data="detailPriceRows.filter((row) => row.label !== '成本价')"
            :columns="[
              { colKey: 'label', title: '价格层级' },
              { colKey: 'ratio', title: '价格系数' },
              { colKey: 'price', title: '价格' },
            ]"
            bordered
          >
            <template #price="{ row }">
              <t-space align="center" size="small">
                <span>{{ row.price }}</span>
                <PriceSourceToggle v-if="row.priceSource" :source="row.priceSource" :available="false" readonly />
              </t-space>
            </template>
          </t-table>
        </t-card>
      </t-space>
    </t-drawer>

    <ProductOperationLogTemplate
      v-model:visible="operationLogDrawerVisible"
      v-model:detail-visible="operationLogDetailVisible"
      :records="operationLogRows"
      :detail="operationLogDetailRow"
      :total="operationLogTotal"
      :loading="operationLogLoading"
      :filter="operationLogFilter"
      :pagination="operationLogPagination"
      :type-options="operationTypeOptions"
      subject-label="大板"
      subject-code-label="大板编号"
      keyword-placeholder="大板名称/ID/大板编号"
      :status-label="operationLogStatusLabel"
      :format-time="formatDateTime"
      :source-label="operationLogSourceLabel"
      :summary-label="finishedProductOperationSummary"
      @filter-change="updateOperationLogFilter"
      @search="handleOperationLogSearch"
      @reset="handleOperationLogReset"
      @page-change="changeOperationLogPage"
      @open-detail="openOperationLogDetailById"
    >
      <template #detail>
        <AdminSectionCard v-if="addedPriceRows.length">
          <h3 class="slab-creation-title">销售信息</h3>
          <t-table
            class="operation-log-detail__prices"
            row-key="key"
            :data="addedPriceRows"
            :columns="creationLogPriceColumns"
            bordered
          >
            <template #label="{ row }">
              <t-tag v-if="row.added" theme="primary" variant="light">{{ row.label }}（新增）</t-tag>
              <span v-else>{{ row.label }}</span>
            </template>
            <template #coefficient="{ row }">
              <t-typography-text v-if="row.added" theme="primary">{{ row.coefficient }}</t-typography-text>
              <span v-else>{{ row.coefficient }}</span>
            </template>
            <template #price="{ row }">
              <t-space align="center" size="small">
                <t-typography-text v-if="row.added" theme="primary">{{ row.price }}</t-typography-text>
                <span v-else>{{ row.price }}</span>
                <PriceSourceToggle v-if="row.priceSource" :source="row.priceSource" :available="false" readonly />
              </t-space>
            </template>
          </t-table>
        </AdminSectionCard>
        <div v-else-if="operationLogDetail && !operationLogTierEvent?.added" class="operation-log-detail">
          <template v-if="operationLogIsCreate && operationLogChangeRows.length">
            <t-space direction="vertical" size="large" class="slab-creation-sections">
              <AdminSectionCard>
                <h3 class="slab-creation-title">图文描述</h3>
                <div class="slab-creation-media-grid">
                  <template v-for="row in creationLogImages" :key="row.field">
                    <div class="operation-log-media-card">
                      <div class="operation-log-media-card__title">{{ row.field }}</div>
                      <button
                        class="operation-log-media-card__preview"
                        type="button"
                        :disabled="!row.afterMedia?.available"
                        :aria-label="`查看${row.field}`"
                        @click="row.afterMedia && openOperationLogMediaPreview(row.afterMedia, row.field)"
                      >
                        <img
                          v-if="row.afterMedia?.available && row.afterMedia.url && row.afterMedia.mediaType === 'image'"
                          :src="row.afterMedia.url"
                          :alt="row.field"
                        />
                        <video
                          v-else-if="
                            row.afterMedia?.available && row.afterMedia.url && row.afterMedia.mediaType === 'video'
                          "
                          :src="row.afterMedia.url"
                          preload="metadata"
                          muted
                          playsinline
                        />
                        <span v-else>{{ mediaAfterFallback(row.afterMedia) }}</span>
                      </button>
                      <div class="operation-log-media-card__hint">
                        {{
                          row.afterMedia?.available
                            ? row.afterMedia.message ||
                              (row.afterMedia.mediaType === 'video' ? '点击播放视频' : '点击查看大图')
                            : '暂无可预览内容'
                        }}
                      </div>
                    </div>
                  </template>
                </div>
              </AdminSectionCard>
              <AdminSectionCard>
                <h3 class="slab-creation-title">基础信息</h3>
                <t-descriptions bordered :column="3" layout="horizontal">
                  <t-descriptions-item label="大板名称" :span="3">
                    {{ operationLogDetail.slabName }}
                  </t-descriptions-item>
                  <t-descriptions-item v-for="row in creationLogBase" :key="row.field" :label="row.field">
                    {{ row.after }}
                  </t-descriptions-item>
                </t-descriptions>
              </AdminSectionCard>
              <AdminSectionCard>
                <h3 class="slab-creation-title">销售信息</h3>
                <t-descriptions bordered :column="3" layout="horizontal">
                  <t-descriptions-item v-for="row in creationLogSales" :key="row.field" :label="row.field">
                    {{ row.after }}
                  </t-descriptions-item>
                </t-descriptions>
                <t-alert
                  v-if="legacyArrivalPrices"
                  theme="info"
                  message="历史日志仅记录已生成的价格，未记录完整价格层级"
                />
                <t-table
                  class="operation-log-detail__prices"
                  row-key="label"
                  :data="creationLogPrices"
                  :columns="creationLogPriceColumns"
                  bordered
                >
                  <template #coefficient="{ row }">
                    <t-typography-text v-if="row.missingReason && row.coefficient === '未填写'" theme="error">
                      {{ row.coefficient }}
                    </t-typography-text>
                    <span v-else>{{ row.coefficient }}</span>
                  </template>
                  <template #price="{ row }">
                    <t-space align="center" size="small">
                      <t-typography-text v-if="row.missingReason" theme="error">{{ row.price }}</t-typography-text>
                      <span v-else>{{ row.price }}</span>
                      <PriceSourceToggle v-if="row.priceSource" :source="row.priceSource" :available="false" readonly />
                    </t-space>
                  </template>
                </t-table>
              </AdminSectionCard>
            </t-space>
          </template>
          <template v-else-if="operationLogChangeRows.length">
            <div class="operation-log-detail__section-title operation-log-detail__section-title--spaced">
              {{ operationLogIsCreate ? '创建时信息' : '变更对比' }}
              <t-tag theme="primary" variant="light">{{ operationLogChangeRows.length }} 项</t-tag>
            </div>
            <div class="operation-log-diff-list">
              <div v-for="row in operationLogChangeRows" :key="row.field" class="operation-log-diff-item">
                <div class="operation-log-diff-item__field">{{ row.field }}</div>
                <t-row v-if="row.mediaType" :gutter="16">
                  <t-col
                    v-for="side in [
                      { label: '修改前', media: row.beforeMedia },
                      { label: '修改后', media: row.afterMedia },
                    ]"
                    :key="side.label"
                    :span="6"
                  >
                    <t-space direction="vertical">
                      <span>{{ side.label }}</span>
                      <ProductLogFieldValue
                        :label="`${row.field} - ${side.label}`"
                        is-media
                        :media="side.media"
                        :missing="!side.media"
                        @preview="
                          openOperationLogMediaPreview(
                            { ...$event, mediaType: $event.mediaType === 'video' ? 'video' : 'image' },
                            `${row.field} - ${side.label}`,
                          )
                        "
                      />
                    </t-space>
                  </t-col>
                </t-row>
                <div v-else-if="operationLogIsCreate" class="operation-log-media-after">
                  <ProductLogFieldValue :label="row.field" :value="row.after" />
                </div>
                <div v-else-if="row.priceTiers?.length" class="operation-log-price-diff">
                  <div class="operation-log-price-diff__header">价格层级</div>
                  <div class="operation-log-price-diff__header">修改前</div>
                  <div class="operation-log-price-diff__arrow-placeholder" />
                  <div class="operation-log-price-diff__header">修改后</div>
                  <template v-for="tier in row.priceTiers" :key="tier.key">
                    <div class="operation-log-price-diff__tier">{{ tier.label }}</div>
                    <div class="operation-log-diff-value operation-log-diff-value--before">
                      <span>价格系数：{{ tier.beforeCoefficient }}</span>
                      <t-space align="center" size="small">
                        <span>价格：{{ tier.beforePrice }}</span>
                        <PriceSourceToggle
                          v-if="tier.beforeSource"
                          :source="tier.beforeSource"
                          :available="false"
                          readonly
                        />
                      </t-space>
                    </div>
                    <t-icon name="arrow-right" class="operation-log-diff-arrow" />
                    <div
                      class="operation-log-diff-value operation-log-diff-value--after"
                      :class="{ 'operation-log-diff-value--removed': operationLogTierEvent }"
                    >
                      <span>价格系数：{{ operationLogTierEvent ? tier.beforeCoefficient : tier.afterCoefficient }}</span>
                      <t-space align="center" size="small">
                        <span>价格：{{ operationLogTierEvent ? tier.beforePrice : tier.afterPrice }}</span>
                        <PriceSourceToggle
                          v-if="operationLogTierEvent ? tier.beforeSource : tier.afterSource"
                          :source="operationLogTierEvent ? tier.beforeSource : tier.afterSource"
                          :available="false"
                          readonly
                        />
                      </t-space>
                    </div>
                  </template>
                </div>
                <div v-else class="operation-log-diff-comparison">
                  <div class="operation-log-diff-value operation-log-diff-value--before">
                    <span class="operation-log-diff-value__label">修改前</span>
                    <ProductLogFieldValue :label="row.field" :value="row.before" />
                  </div>
                  <t-icon name="arrow-right" class="operation-log-diff-arrow" />
                  <div class="operation-log-diff-value operation-log-diff-value--after">
                    <span class="operation-log-diff-value__label">{{
                      operationLogIsCreate ? '创建时' : '修改后'
                    }}</span>
                    <ProductLogFieldValue :label="row.field" :value="row.after" />
                  </div>
                </div>
              </div>
            </div>
          </template>
        </div>
      </template>
    </ProductOperationLogTemplate>

    <AdminMediaPreviewDialog
      v-model:visible="uploadPreviewDialogVisible"
      :header="uploadPreviewTitle"
      :prevent-scroll-through="false"
      @close="uploadPreviewDialogVisible = false"
    >
      <video
        v-if="uploadPreviewType === 'video' && uploadPreviewUrl"
        class="upload-large-preview"
        :src="uploadPreviewUrl"
        controls
      />
      <img
        v-else-if="uploadPreviewUrl"
        class="upload-large-preview"
        :src="uploadPreviewUrl"
        :alt="uploadPreviewTitle"
      />
    </AdminMediaPreviewDialog>

    <AdminDialog
      v-model:visible="batchPriceVisible" header="批量定价" :confirmation="operationConfirmation('保存价格', true)" width="520px"
      dialog-class-name="zdm-admin-dialog zdm-admin-single-form"
      confirm-function="submit" :confirm-btn="{ loading: saving }"
      @confirm="saveBatchPrice" @cancel="batchPriceVisible = false"
    >
      <t-form :data="batchDraft" label-width="128px" colon>
        <t-form-item label="已选大板">{{ selectedKeys.length }} 片</t-form-item>
        <t-form-item label="定价方式">
          <t-radio-group v-model="batchMode" @change="clearBatchPrices">
            <t-radio-button value="amount">统一金额</t-radio-button>
            <t-radio-button value="coefficient">统一系数</t-radio-button>
          </t-radio-group>
        </t-form-item>
        <t-form-item v-for="field in batchFields" :key="field.key" :label="field.label"
          :status="batchErrors[field.key] ? 'error' : undefined" :tips="batchErrors[field.key]">
          <DecimalInput v-model="batchDraft[field.key]" plain :decimal-places="2"
            :placeholder="'请输入' + field.label + (batchMode === 'amount' ? '金额' : '系数')" />
        </t-form-item>
        <t-form-item label="填写说明">
          {{ batchMode === 'amount' ? '金额单位为元。' : '例如填 1.20，按每片的成本价加价 20%。' }}填写的项目改为手工定价，留空的项目保持不变。
        </t-form-item>
      </t-form>
    </AdminDialog>
    <AdminConfirmDialog
      v-model:visible="confirmDialogVisible"
      :loading="saving"
      :function="buttonFunctionFor('stock', confirmState.type)"
      :action="confirmAction"
      object-type="大板"
      :object-name="confirmState.row?.name"
      @confirm="handleConfirmSubmit"
      @cancel="closeConfirmDialog"
      @close="closeConfirmDialog"
    >
      {{ confirmState.content }}
    </AdminConfirmDialog>

    <t-dialog
      v-model:visible="reasonDialogVisible"
      :header="reasonDialogTitle"
      width="520px"
      placement="center"
      :confirm-btn="handleReasonSubmitButton"
      :cancel-btn="cancelButtonProps('取消')"
      @confirm="handleReasonSubmitOnce"
      @cancel="closeReasonDialog"
      @close="closeReasonDialog"
    >
      <t-form ref="reasonFormRef" :data="reasonForm" :rules="reasonFormRules" label-width="100px" colon>
        <t-alert
          v-if="reasonState.type === 'deleteExternal'"
          class="external-delete-warning"
          theme="warning"
          message="该大板为外部系统创建，删除后将物理移除该大板，且不会进入回收站，操作不可恢复。"
        />
        <t-form-item
          name="reason"
          :label="reasonState.type === 'deleteExternal' ? '删除原因' : '下架原因'"
          required-mark
        >
          <t-select
            v-model="reasonForm.reason"
            :placeholder="controlPlaceholder(reasonState.type === 'deleteExternal' ? '删除原因' : '下架原因', 'select')"
          >
            <t-option
              v-for="item in reasonState.type === 'deleteExternal' ? externalDeleteReasons : offShelfReasons"
              :key="item"
              :label="item"
              :value="item"
            />
          </t-select>
        </t-form-item>
        <t-form-item name="detail" label="详细说明">
          <t-textarea v-model="reasonForm.detail" :maxlength="100" placeholder="请输入详细说明" :autosize="{}" />
        </t-form-item>
      </t-form>
    </t-dialog>

    <AdminDialog
      v-model:visible="offShelfHistoryVisible"
      :confirmation="{ kind: 'close', text: '关闭' }"
      confirm-function="close"
      header="大板历史下架原因"
      dialog-class-name="zdm-admin-responsive-dialog"
      width="800px"
      :cancel-btn="null"
      @confirm="closeOffShelfHistory"
      @close="closeOffShelfHistory"
    >
      <t-table
        v-if="offShelfHistoryRecords.length"
        row-key="id"
        :data="offShelfHistoryRecords"
        :columns="offShelfHistoryColumns"
        table-layout="fixed"
      >
        <template #detailReason="{ row }">
          <div class="off-shelf-history-detail">{{ row.detailReason || '-' }}</div>
        </template>
        <template #offShelvedAt="{ row }">{{ formatDateTime(row.offShelvedAt) }}</template>
      </t-table>
      <t-empty v-else description="暂无下架记录" />
    </AdminDialog>
    <OperationsBatchShelfResult
      v-model:visible="batchShelfResultVisible"
      :result="batchShelfResult"
      :operation="batchOperation"
      object-type="大板"
    />
  </div>
</template>

<script setup lang="ts">
import { pricingColumn, catalogPricing, pricingTabs, pricingScope, inPricingTab } from '@/services/catalogPricing';
import { useBoundServerFields, useServerFieldValidation } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { useDialogLoading } from '@/composables/useDialogLoading';
import { usePendingAction } from '@/composables/usePendingAction';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { OperationBlockedError } from '@/services/http';
import { useOperationPreflight, requireCondition } from '@/composables/useOperationPreflight';
import { useListBatchSelection } from '@/components/foundation';
import { approximateRate, supplyRate } from '@/utils/supplyPrice';
import PricingSheet from '../pricing/PricingSheet.vue';
import { guideAmount, buildSlabPriceUpdate } from '../shared/slabGuidePrice';
import { deleteProductsBatch } from '@/services/productBatchDelete';
import { canBatchDelete } from '@/services/productBatchPermissions';
import { batchRequestError } from '@/services/productBatchFeedback';
import OperationsBatchShelfResult from '@/components/OperationsBatchShelfResult.vue';
import { batchShelfProducts, type BatchShelfResult } from '@/services/operationsBatchShelf';
const batchOperation = ref<'上架' | '删除'>('上架');
const batchShelfResultVisible = ref(false);
const batchShelfResult = ref<BatchShelfResult>({ total: 0, successCount: 0, failureCount: 0, failures: [] });
import DecimalInput from '@/components/DecimalInput.vue';
import { useRoute } from 'vue-router';
import ProductListIdentity, { productIdentityColumnWidth } from '@/components/ProductListIdentity.vue';
import ProductIdCopy from '@/components/ProductIdCopy.vue';
import { initialProductListTab, isAllProductStatus, productCreationColumns } from '@/services/productAllView';
import WarehouseEntryInformation from '@/components/WarehouseEntryInformation.vue';
import { useStateActivitySort } from '@/composables/useStateActivitySort';
import { operationConfirmation, dialogButtonProps } from '@/components/foundation/actions/confirmation';
import { buttonTheme, buttonFunctionFor, cancelButtonProps } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { stateActivitySortIcon, stateActivityColumns } from '@/services/productStateActivity';
import { fillSlabProductForm, formatPrice, formatRatio, toNumber } from '../shared/slabPageMapping';
import { buildSlabPriceRows, buildSlabSalesPriceRows } from '../shared/slabPriceRows';
import { buildSlabPriceTierComparison } from '../shared/operationLogPriceTiers';
import { priceTierEvent } from '@/components/product-logs/priceTierEvent';
import { useSlabOperationLogPresentation } from '../shared/slabOperationLogPresentation';
import { useSlabOperationLogs } from '../shared/useSlabOperationLogs';
import { slabBatchButtons, slabRowButtons, type SlabBatchAction, type SlabRowAction } from '../shared/slabPageActions';
import { filterSlabItems, offShelfTimestamp } from '../shared/slabListFilter';
import { createSlabFormRules } from '../shared/slabFormRules';
import {
  tabs,
  pageSizeOptions,
  externalDeleteReasons,
  offShelfReasons,
  makeFilterState,
  makeProductForm,
  type FilterState,
  type OperationLogMediaValue,
  type DrawerPriceRow,
  type DetailMediaItem,
  type SlabItem,
  type ProductForm,
  type CornerFieldKey,
  type MeasurementField,
} from '../shared/slabPageModel';
import { formatProductDateTime as formatDateTime } from '@/utils/formatProductDateTime';
import SlabProductFormLayout from './components/SlabProductFormLayout.vue';
import PriceSourceToggle from '@/pages/finished-stock/management/components/PriceSourceToggle.vue';
import SpecPriceInput from '@/pages/finished-stock/management/components/SpecPriceInput.vue';
import type { FormInstanceFunctions, FormRule, PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import SlabRowWarnings from './components/SlabRowWarnings.vue';
import ProductOperationLogTemplate from '@/components/product-logs/ProductOperationLogTemplate.vue';
import ProductLogFieldValue from '@/components/product-logs/ProductLogFieldValue.vue';
import {
  finishedProductOperationSummary,
  canonicalProductOperationType,
  productLogFilterOptions,
  type ProductOperationLogRow,
} from '@/services/productOperationLog';
import { usePermissionTabs } from '@/composables/usePermissionTabs';
import {
  adminFeedback,
  AdminConfirmDialog,
  AdminDialog,
  AdminMediaPreviewDialog,
  AdminMediaUpload,
  AdminListLayout,
  AdminPagination,
  AdminSectionCard,
  type AdminMediaValue,
} from '@/components/foundation';
import {
  getSlabGuidePriceSetting,
  listSlabMarkupConfigurationOptions,
  type SlabMarkupConfigurationRecord,
} from '@/services/slabMarkupConfigurations';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import {
  clearRecycleSlabs,
  deleteSlab,
  deleteSlabs,
  getSlabPublishOptions,
  listSlabs,
  getSlabDetail,
  removeSlab,
  updateSlab,
  updateSlabStatuses,
  checkSlabAction,
  type SlabOperationLogRecord,
  type SlabOffShelfRecord,
  type SlabPublisherType,
  type SlabPublishOptions,
  type SlabRecord,
  type SlabStatus,
  type SlabPrice,
} from '@/services/slabs';
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue';
type PublisherType = SlabPublisherType;
type SlabTab = SlabStatus | 'all';
type RowAction = SlabRowAction;
type BatchAction = SlabBatchAction | 'batchPrice';
type ConfirmType =
  | 'shelf'
  | 'delete'
  | 'restore'
  | 'batchDelete'
  | 'batchShelf'
  | 'batchRestore'
  | 'purge'
  | 'batchPurge'
  | 'clearRecycle';
type UploadItemKey = 'main' | 'scan' | 'design' | 'video';
type SalesNumberChangeContext = {
  type?: string;
};
const pricing = useRoute().meta.pricing === true;
const pricingApi = catalogPricing<SlabRecord>('slabs');
const canPrice = (action: string, tab: SlabTab) =>
  hasPermission(getLoginUser(), productPermissionPrefix.value + '.' + pricingScope(tab) + '.' + action);
const activeTab = ref<SlabTab>(initialProductListTab(useRoute().query.tab));
const operations = useOperationPreflight(() => activeTab.value);
const preparation = useContentRequest();
operations.onInvalidate(preparation.cancel);

const { descending, tableSort, toggleTimeSort, onTimeSortChange } = useStateActivitySort(activeTab, () => {
  currentPagination.value.current = 1;
});
const loginUser = computed(() => getLoginUser());
const productPermissionPrefix = computed(() => pricing ? 'supply-chain.slab-pricing' : 'admin.slab-management');
const slabPermissionScope: Record<SlabTab, string> = {
  all: 'all',
  warehouse: 'warehouse',
  selling: 'selling',
  soldOut: 'sold-out',
  recycle: 'recycle',
};
const slabPermission = (status: SlabTab, action: string) =>
  `${productPermissionPrefix.value}.${slabPermissionScope[status]}.${action}`;
const hasSlabAction = (status: SlabTab, action: string) =>
  hasPermission(loginUser.value, slabPermission(status, action));
const canViewOperationLogs = computed(() =>
  !pricing && hasPermission(loginUser.value, `${productPermissionPrefix.value}.operation-log.view`),
);
const { visibleTabs: slabTabs, showTabRail: showSlabTabRail } = usePermissionTabs({
  tabs: pricing ? (pricingTabs as {value: SlabTab; label: string}[]) : tabs.filter(tab => tab.value !== 'recycle'),
  activeTab,
  canAccess: (tab) => pricing ? canPrice('view', tab.value) :
    hasSlabAction(tab.value, 'view') &&
    (tab.value !== 'all' || hasSlabAction('warehouse', 'view') || hasSlabAction('selling', 'view')),
});
const loading = ref(false);
const saving = ref(false);
const selectedKeys = ref<number[]>([]);
const productDialogVisible = ref(false);
const productPriceSubmitted = ref(false);
const productPriceSession = ref(0);
const productLayoutRef = ref<InstanceType<typeof SlabProductFormLayout>>();
const productTab = ref('images');
const editingRowId = ref<number | null>(null);
const salesFormRef = ref<FormInstanceFunctions>();
const reasonFormRef = ref<FormInstanceFunctions>();
const productForm = reactive<ProductForm>(makeProductForm());
const detailDrawerVisible = ref(false);
const detailDrawerRow = ref<SlabItem | null>(null);
const {
  operationLogDrawerVisible,
  operationLogLoading,
  operationLogs,
  operationLogTotal,
  operationLogDetailVisible,
  operationLogDetail,
  operationLogFilter,
  operationLogPagination,
  updateOperationLogFilter,
  changeOperationLogPage,
  openOperationLogDrawer,
  handleOperationLogSearch,
  handleOperationLogReset,
  openOperationLogDetailById,
} = useSlabOperationLogs();
const detailPriceRows = ref<DrawerPriceRow[]>([]);
const detailMediaItems = computed<DetailMediaItem[]>(() => {
  const row = detailDrawerRow.value;
  if (!row) return [];
  return [
    { label: '1:1主图', url: row.image, type: 'image' },
    { label: '扫描图', url: row.scanImageUrl, type: 'image' },
    { label: '设计图', url: row.designImageUrl, type: 'image' },
    { label: '商品视频', url: row.videoUrl, coverUrl: row.videoCoverUrl, type: 'video' },
  ];
});
const confirmDialogVisible = ref(false);
const reasonDialogVisible = ref(false);
const offShelfHistoryVisible = ref(false);
const offShelfHistoryTooltips = reactive<Record<number, boolean>>({});
const offShelfHistoryRow = ref<SlabItem | null>(null);
const offShelfHistoryRecords = computed(() =>
  [...(offShelfHistoryRow.value?.offShelfRecords ?? [])].sort((left, right) => {
    const timeDifference = offShelfTimestamp(right) - offShelfTimestamp(left);
    return timeDifference || right.id - left.id;
  }),
);
const offShelfHistoryColumns: PrimaryTableCol<SlabOffShelfRecord>[] = [
  { colKey: 'standardReason', title: '下架原因', width: 120 },
  { colKey: 'detailReason', title: '详细说明', minWidth: 240 },
  { colKey: 'offShelvedByName', title: '下架人', width: 110 },
  { colKey: 'offShelvedAt', title: '下架时间', width: 170 },
];
const operationTypeOptions = computed(() => productLogFilterOptions('admin'));
const toOperationLogRow = (row: SlabOperationLogRecord): ProductOperationLogRow => ({
  id: row.id,
  subjectName: row.slabName,
  subjectId: row.slabId,
  subjectCode: row.slabSerialNo,
  operationType: row.operationType,
  operationSummary: priceTierEvent(row)?.summary ?? row.operationSummary,
  operatorName: row.operatorName,
  operatedAt: row.operatedAt,
  operationSource: row.operationSource,
  beforeStatus: row.beforeStatus,
  afterStatus: row.afterStatus,
  standardReason: row.standardReason,
  detailReason: row.detailReason,
});
const operationLogTierEvent = computed(() => operationLogDetail.value && priceTierEvent(operationLogDetail.value));
const operationLogRows = computed(() => operationLogs.value.map(toOperationLogRow));
const operationLogDetailRow = computed(() => operationLogDetail.value && toOperationLogRow(operationLogDetail.value));
const operationLogSourceLabel = (row: ProductOperationLogRow) =>
  operationSourceLabel((row.operationSource || 'MANUAL') as SlabOperationLogRecord['operationSource']);
const {
  mediaAfterFallback,
  operationLogIsCreate,
  operationLogChangeRows,
  creationLogImages,
  creationLogBase,
  creationLogSales,
} = useSlabOperationLogPresentation(
  operationLogDetail,
  () => markupConfigurations.value,
  () => operationStatusLabels,
);
const legacyArrivalPrices = computed(() => {
  if (canonicalProductOperationType(operationLogDetail.value?.operationType || '') !== 'SOURCE_SHELF') return false;
  try {
    return JSON.parse(operationLogDetail.value?.changeDetails || '{}')['价格层级']?.complete !== true;
  } catch {
    return true;
  }
});
const creationLogPriceColumns = computed(() => [
  { colKey: 'label', title: '价格层级' },
  { colKey: 'coefficient', title: '价格系数' },
  { colKey: 'price', title: '价格' },
]);
const addedPriceRows = computed(() => {
  const event = operationLogTierEvent.value;
  const snapshot = event?.snapshot;
  if (!snapshot) return [];
  const amount = (value?: number | null) => value == null ? '未填写' : Number(value).toFixed(2);
  return [
    { key: 'cost', label: '成本价', coefficient: '—', price: amount(snapshot.costPrice) },
    { key: 'guide', label: '指导价', coefficient: amount(snapshot.guidePriceCoefficient), price: amount(snapshot.guidePrice) },
    ...buildSlabPriceTierComparison([], snapshot.tiers, []).map((tier) => ({
      key: tier.key, label: tier.label, coefficient: tier.afterCoefficient, price: tier.afterPrice,
      priceSource: tier.afterSource, added: tier.key === String(event.id),
    })),
  ];
});
const creationLogPrices = computed(() => {
  if (!operationLogIsCreate.value) return [];
  const rows = operationLogChangeRows.value;
  const value = (field: string) => rows.find((row) => row.field === field)?.after ?? '未填写';
  const tiers = rows.find((row) => row.field === '价格层级')?.priceTiers ?? [];
  return [
    {
      label: '指导价',
      coefficient: value('指导价系数'),
      price: value('指导价'),
      priceSource: value('指导价来源') === '跟随配置' ? ('auto' as const)
        : value('指导价来源') === '手工价格' ? ('manual' as const) : undefined,
    },
    ...tiers.map((tier) => ({
      label: tier.label,
      coefficient: tier.afterCoefficient,
      price: tier.afterPrice,
      missingReason: tier.afterMissingReason,
      priceSource:
        value(`${tier.label}价格来源`) === '跟随配置'
          ? ('auto' as const)
          : value(`${tier.label}价格来源`) === '手工价格'
            ? ('manual' as const)
            : undefined,
    })),
  ];
});
const operationSourceLabel = (source: SlabOperationLogRecord['operationSource']) =>
  ({
    MANUAL: '运营管理平台',
    EXTERNAL_API: '外部接口',
    SYSTEM: '系统任务',
    SUPPLY_CHAIN: '供应链协同系统',
  })[source] || source;
const operationStatusLabels: Record<string, string> = {
  warehouse: '仓库中',
  selling: '已上架',
  soldOut: '已售完',
  recycle: '回收站',
  purged: '已彻底删除',
};
const operationLogStatusLabel = (value?: string | null) => (value ? operationStatusLabels[value] || value : '—');
const uploadPreviews = reactive<Partial<Record<UploadItemKey, AdminMediaValue>>>({});
const invalidMeasurementFields = reactive(new Set<MeasurementField>());
const uploadPreviewDialogVisible = ref(false);
const uploadPreviewTitle = ref('');
const uploadPreviewUrl = ref('');
const uploadPreviewType = ref<'image' | 'video'>('image');
const markupConfigurations = ref<SlabMarkupConfigurationRecord[]>([]);
const guidePriceSettingCoefficient = ref<number>();
const publishOptions = reactive<SlabPublishOptions>({
  varieties: [],
  origins: [],
  textures: [],
  colorCategories: [],
  grades: [],
  suppliers: [],
  storeLevels: [],
});
const varietyOptions = computed(() => publishOptions.varieties.map((item) => item.label));
const originOptions = computed(() => publishOptions.origins.map((item) => item.label));
const textureFilterOptions = computed(() => publishOptions.textures.map((item) => item.label));
const colorOptions = computed(() => publishOptions.colorCategories.flatMap((item) => item.children));
const formatGradeOption = (grade: SlabPublishOptions['grades'][number]) =>
  grade.description ? `${grade.label}（${grade.description}）` : grade.label;
const gradeFilterOptions = computed(() =>
  publishOptions.grades.map((item) => ({ value: formatGradeOption(item), label: formatGradeOption(item) })),
);
const colorCascaderOptions = computed(() =>
  publishOptions.colorCategories.map((category) => ({
    value: `category-${category.id}`,
    label: category.label,
    disabled: category.status === 'disabled',
    children: category.children.map((color) => ({
      value: color.id,
      label: color.label,
      disabled: color.status === 'disabled',
    })),
  })),
);
const colorFilterCascaderOptions = computed(() =>
  publishOptions.colorCategories.map((category) => ({
    value: `filter-category-${category.id}`,
    label: category.label,
    disabled: category.status === 'disabled',
    children: category.children.map((color) => ({
      value: color.label,
      label: color.label,
      disabled: color.status === 'disabled',
    })),
  })),
);
const supplierFilterOptions = computed(() =>
  publishOptions.suppliers.map((item) => ({ id: item.id, name: item.label })),
);
const filters = reactive<Record<SlabTab, FilterState>>({
  all: makeFilterState(),
  warehouse: makeFilterState(),
  selling: makeFilterState(),
  soldOut: makeFilterState(),
  recycle: makeFilterState(),
});
const appliedFilters = reactive<Record<SlabTab, FilterState>>({
  all: makeFilterState(),
  warehouse: makeFilterState(),
  selling: makeFilterState(),
  soldOut: makeFilterState(),
  recycle: makeFilterState(),
});
const paginations = reactive<
  Record<
    SlabTab,
    {
      current: number;
      pageSize: number;
    }
  >
>({
  all: { current: 1, pageSize: 10 },
  warehouse: { current: 1, pageSize: 10 },
  selling: { current: 1, pageSize: 10 },
  soldOut: { current: 1, pageSize: 10 },
  recycle: { current: 1, pageSize: 10 },
});
const tableData = ref<SlabItem[]>([]);
// A row must be visible and writable in the same permission scope.
const allowsPricing = (row: SlabItem, action: 'view' | 'price' | 'batch-price') =>
  pricingTabs.some(({ value }) => inPricingTab(row, value) && canPrice('view', value) && canPrice(action, value));
const canViewSlab = (row: SlabItem) => allowsPricing(row, 'view');
const canEditSlab = (row: SlabItem) => allowsPricing(row, 'price');
const canBatchSlab = (row: SlabItem) => allowsPricing(row, 'batch-price');
const sheetLevels = computed(() => publishOptions.storeLevels.map(level => {
  const config = markupConfigurations.value.find(item => item.storeLevelId === level.id);
  return { id: level.id, name: level.label, configurationId: config?.id, priceCoefficient: config?.priceCoefficient };
}));
const normalizeStatus = (status?: string): SlabStatus => {
  if (status === 'selling' || status === 'soldOut' || status === 'recycle') return status;
  return 'warehouse';
};
const normalizePublisherType = (publisherType?: string): PublisherType =>
  publisherType === '接口获取' ? '接口获取' : '平台发布';
const originById = (id?: number) => publishOptions.origins.find((item) => item.id === id);
const varietyById = (id?: number) => publishOptions.varieties.find((item) => item.id === id);
const supplierById = (id?: number) => publishOptions.suppliers.find((item) => item.id === id);
const publishOptionLabel = (options: SlabPublishOptions[keyof SlabPublishOptions], id?: number) =>
  options.find((item) => item.id === id)?.label || '-';
const gradeLabelById = (id?: number) => {
  const grade = publishOptions.grades.find((item) => item.id === id);
  return grade ? formatGradeOption(grade) : '-';
};
const formatSize = (record: SlabRecord) => {
  const dimensions = [record.lengthMm, record.widthMm, record.thicknessMm];
  return dimensions.some((item) => item == null) ? '-' : `${dimensions.join(' x ')}mm`;
};
const productAreaSquareMeter = computed(() => {
  if (!isValidMeasurement(productForm.length, true) || !isValidMeasurement(productForm.width, true)) return undefined;
  const length = Number(productForm.length);
  const width = Number(productForm.width);
  if (!(length > 0 && width > 0)) return undefined;
  return Number(((length * width) / 1000000).toFixed(2));
});
const toSlabItem = (record: SlabRecord): SlabItem => {
  const variety = varietyById(record.varietyId);
  const supplier = supplierById(record.supplierId);
  return {
    pricingStatus: record.pricingStatus,
    pricedCount: record.pricedCount,
    id: record.id,
    upstreamStates: record.upstreamStates,
    sourceStatus: record.sourceStatus,
    sourceMessage: record.sourceMessage,
    operationsSnapshotMissing: record.operationsSnapshotMissing,
    stock: record.stock,
    blockNo: record.blockNo ?? '',
    sourceOffShelfRecords: record.sourceOffShelfRecords,
    supplierId: record.supplierId,
    varietyId: record.varietyId,
    originId: record.originId,
    textureId: record.textureId,
    colorId: record.colorId,
    gradeId: record.gradeId,
    code: record.serialNo ?? '',
    image: record.mainImageUrl || '',
    mainImageMediaId: record.mainImageMediaId,
    scanImageMediaId: record.scanImageMediaId,
    designImageMediaId: record.designImageMediaId,
    videoMediaId: record.videoMediaId,
    videoCoverMediaId: record.videoCoverMediaId,
    scanImageUrl: record.scanImageUrl,
    designImageUrl: record.designImageUrl,
    videoUrl: record.videoUrl,
    videoCoverUrl: record.videoCoverUrl,
    name: record.name,
    size: formatSize(record),
    origin: record.originName || originById(record.originId)?.label || '-',
    texture: publishOptionLabel(publishOptions.textures, record.textureId),
    color: publishOptionLabel(colorOptions.value, record.colorId),
    grade: gradeLabelById(record.gradeId),
    tenant: record.supplierName || supplier?.label || (record.supplierId ? `供应商 #${record.supplierId}` : '平台自营'),
    store: record.warehouse || '-',
    publisherType: normalizePublisherType(record.publisherType),
    stateOperatorName: record.stateOperatorName,
    stateOperatedAt: record.stateOperatedAt,
    warehouseEntryType: record.warehouseEntryType,
    warehouseEntryReason: record.warehouseEntryReason,
    warehouseEntryDetail: record.warehouseEntryDetail,
    createdByName: record.createdByName?.trim() || '-',
    createdAt: record.createdAt || '',
    price: {
      cost: record.costPrice == null ? '' : String(record.costPrice),
      guide: record.guidePrice == null ? '' : String(record.guidePrice),
    },
    guidePriceSource: record.guidePriceSource,
    guidePriceCoefficient: record.guidePriceCoefficient,
    status: normalizeStatus(record.effectiveStatus ?? record.status),
    variety: record.varietyName || variety?.label || (record.varietyId ? `品种 #${record.varietyId}` : '-'),
    sku: record.serialNo ?? '',
    lengthMm: record.lengthMm,
    widthMm: record.widthMm,
    thicknessMm: record.thicknessMm,
    toleranceMm: record.toleranceMm,
    corner1LengthMm: record.corner1LengthMm,
    corner1WidthMm: record.corner1WidthMm,
    corner2LengthMm: record.corner2LengthMm,
    corner2WidthMm: record.corner2WidthMm,
    corner3LengthMm: record.corner3LengthMm,
    corner3WidthMm: record.corner3WidthMm,
    corner4LengthMm: record.corner4LengthMm,
    corner4WidthMm: record.corner4WidthMm,
    areaSquareMeter: record.areaSquareMeter,
    markupPrices: record.markupPrices,
    offShelfRecords: record.offShelfRecords ?? [],
  };
};
const upsertSlabItem = (record: SlabRecord) => {
  const nextItem = toSlabItem(record);
  const index = tableData.value.findIndex((item) => item.id === record.id);
  if (index >= 0) tableData.value[index] = nextItem;
  else tableData.value.unshift(nextItem);
  return nextItem;
};
let slabLoadGeneration = 0;
const loadSlabs = async (current?: () => boolean) => {
  const generation = ++slabLoadGeneration;
  loading.value = true;
  try {
    const [records, publishOptionsResult, markupResult, guideSetting] = await Promise.all([
      pricing ? pricingApi.list() : listSlabs(),
      getSlabPublishOptions(),
      pricing ? listSlabMarkupConfigurationOptions() : Promise.resolve([]),
      pricing ? getSlabGuidePriceSetting() : Promise.resolve(undefined),
    ]);
    if (generation !== slabLoadGeneration || (current && !current())) return;
    Object.assign(publishOptions, publishOptionsResult);
    markupConfigurations.value = markupResult;
    guidePriceSettingCoefficient.value = guideSetting?.priceCoefficient;
    tableData.value = records.map(toSlabItem);
    const selectableIds = new Set(tableData.value.map((row) => row.id));
    selectedKeys.value = selectedKeys.value.filter((id) => selectableIds.has(id));
  } catch (error) {
    if (generation !== slabLoadGeneration || (current && !current())) return;
    if (current) throw error;
    tableData.value = [];
    adminFeedback.actionError({ action: '加载大板数据', error, fallback: '请稍后重试' });
  } finally {
    if (generation === slabLoadGeneration) loading.value = false;
  }
};
onMounted(loadSlabs);
watch(getLoginUser, () => {
  if (!pricing) return;
  tableData.value = [];
  selectedKeys.value = [];
  publishOptions.storeLevels = [];
  markupConfigurations.value = [];
  guidePriceSettingCoefficient.value = undefined;
  batchPriceVisible.value = false;
  if (productDialogVisible.value) closeProductDialog();
  void loadSlabs();
});
const confirmState = reactive<{
  type: ConfirmType;
  row: SlabItem | null;
  content: string;
}>({
  type: 'shelf',
  row: null,
  content: '',
});
const confirmAction = computed(() => {
  const actionMap: Record<ConfirmType, string> = {
    shelf: '上架',
    delete: '删除',
    restore: '放回',
    batchDelete: '批量删除',
    batchShelf: '批量上架',
    batchRestore: '批量放回',
    purge: '彻底删除',
    batchPurge: '批量彻底删除',
    clearRecycle: '清空回收站',
  };
  return actionMap[confirmState.type];
});
const reasonState = reactive<{
  type: 'deleteExternal' | 'offShelf';
  row: SlabItem | null;
  isBatch: boolean;
}>({
  type: 'offShelf',
  row: null,
  isBatch: false,
});
const reasonDialogTitle = computed(() => {
  if (reasonState.type === 'deleteExternal') return '删除大板';
  return reasonState.isBatch ? '批量下架大板' : '下架大板';
});
const reasonForm = reactive({
  reason: '',
  detail: '',
});
const reasonFormRules = computed<Record<string, FormRule[]>>(() => ({
  reason: [
    {
      required: true,
      trigger: 'submit',
      message: reasonState.type === 'deleteExternal' ? '请选择删除原因' : '请选择下架原因',
    },
  ],
  detail: [],
}));
// AdminMediaUpload requires an upload callback even for disabled previews.
const rejectReadonlyUpload = (): Promise<never> => Promise.reject();
const uploadItems: {
  key: UploadItemKey;
  title: string;
  accept: string;
}[] = [
  { key: 'main', title: '1:1主图', accept: 'image/*' },
  { key: 'scan', title: '扫描图', accept: 'image/*' },
  { key: 'design', title: '设计图', accept: 'image/*' },
  { key: 'video', title: '商品视频', accept: 'video/*' },
];
const cornerFields: {
  key: CornerFieldKey;
  label: string;
}[] = [
  { key: 'corner1Length', label: '扣角1长' },
  { key: 'corner1Width', label: '扣角1宽' },
  { key: 'corner2Length', label: '扣角2长' },
  { key: 'corner2Width', label: '扣角2宽' },
  { key: 'corner3Length', label: '扣角3长' },
  { key: 'corner3Width', label: '扣角3宽' },
  { key: 'corner4Length', label: '扣角4长' },
  { key: 'corner4Width', label: '扣角4宽' },
];
const salesPriceRows = computed(() =>
  buildSlabSalesPriceRows(editingRowId.value, tableData.value, publishOptions.storeLevels, markupConfigurations.value),
);
const partnerPriceRows = computed(() => salesPriceRows.value);
const guideRatioFieldName = computed(() => 'guideRatio');
const guidePriceFieldName = computed(() => 'guidePrice');
const { isValidMeasurement, isValidSalesNumber, salesRules } = createSlabFormRules(
  invalidMeasurementFields,
  cornerFields,
);
// Fixed pixel widths; update only when the tab action buttons change.
const operationWidths = {
  all: 208,
  warehouse: 184,
  selling: 208,
  soldOut: 104,
  recycle: 204,
};
const columns = computed<PrimaryTableCol<TableRowData>[]>(() => {
  const baseColumns: PrimaryTableCol<TableRowData>[] = [
    { colKey: 'select', title: 'selectTitle', width: 48, align: 'center' },
    { colKey: 'image', title: '商品主图', width: 96 },
    { colKey: 'slab', title: '大板名称/ID/编号', width: productIdentityColumnWidth, minWidth: productIdentityColumnWidth },
    { colKey: 'blockNo', title: '荒料编号', width: 140, ellipsis: true },
    { colKey: 'variety', title: '品种', width: 140 },
    { colKey: 'origin', title: '产地', width: 110 },
    { colKey: 'texture', title: '纹理', width: 110 },
    { colKey: 'color', title: '色系', width: 110 },
    { colKey: 'grade', title: '等级', width: 160 },
    { colKey: 'size', title: '尺寸', width: 170 },
    { colKey: 'tenant', title: '供应商', width: 180 },
    pricingColumn,
    ...(pricing ? [{ colKey: 'price.cost', title: '成本价', width: 130, cell: (_: unknown, { row }: { row: TableRowData }) => row.price.cost || '-' }] : []),
  ];
  if (!pricing && (activeTab.value === 'warehouse' || activeTab.value === 'all'))
    baseColumns.push({ colKey: 'warehouseEntry', title: '入库类型 / 详细说明', minWidth: 240 });
  baseColumns.push(
    ...(pricing || activeTab.value === 'all'
      ? productCreationColumns(toggleTimeSort)
      : stateActivityColumns(activeTab.value, toggleTimeSort)),
  );
  baseColumns.push({
    colKey: 'operation',
    title: '操作',
    width: operationWidths[activeTab.value],
    align: 'left',
    fixed: 'right',
  });
  return selectionColumns(baseColumns, 'select');
});
const currentFilter = computed(() => filters[activeTab.value]);
const currentAppliedFilter = computed(() => appliedFilters[activeTab.value]);
const currentPagination = computed(() => paginations[activeTab.value]);
watch(activeTab, (tab) => {
  paginations[tab].current = 1;
});
const selectedKeySet = computed(() => new Set(selectedKeys.value));
const currentPageIds = computed(() => pageData.value.map((item) => item.id));
const pageAllSelected = computed(
  () => currentPageIds.value.length > 0 && currentPageIds.value.every((id) => selectedKeySet.value.has(id)),
);
const pagePartiallySelected = computed(
  () => currentPageIds.value.some((id) => selectedKeySet.value.has(id)) && !pageAllSelected.value,
);
const filteredData = computed(() => {
  const source = pricing ? tableData.value.filter(row => inPricingTab(row, activeTab.value)
      && (!currentAppliedFilter.value.productStatus || row.status === currentAppliedFilter.value.productStatus))
    : tableData.value.filter(row => hasSlabAction(row.status, 'view'));
  return filterSlabItems(source, pricing ? 'all' : activeTab.value, currentAppliedFilter.value, descending.value);
});const pageData = computed(() => {
  const start = (currentPagination.value.current - 1) * currentPagination.value.pageSize;
  return filteredData.value.slice(start, start + currentPagination.value.pageSize);
});
const shelfErrors = reactive<Record<number, string>>({});
const paginationTotal = computed(() => filteredData.value.length);
const pageCount = computed(() => Math.max(Math.ceil(paginationTotal.value / currentPagination.value.pageSize), 1));
const batchButtons = computed(() => {
  if (pricing) return tableData.value.some(canBatchSlab)
    ? [{ action: 'batchPrice' as const, label: '批量定价', icon: 'edit', className: '', batch: true }] : [];
  return activeTab.value === 'selling' && hasSlabAction('selling', 'batch-off-shelf')
    ? [{ action: 'batchOffShelf' as const, label: '批量下架', icon: 'download', className: 'brown-button', batch: true }] : [];
});
const { hasBatchActions, selectionColumns } = useListBatchSelection(batchButtons, selectedKeys, activeTab);
const tabLabel = (tab: { label: string; value: SlabTab }) => {
  const count = pricing ? tableData.value.filter(row => inPricingTab(row, tab.value)).length : tableData.value.filter((item) =>
    tab.value === 'all'
      ? isAllProductStatus(item.status) && hasSlabAction(item.status, 'view')
      : item.status === tab.value,
  ).length;
  return `${tab.label}（${count}）`;
};
const rowActions = (row: SlabItem) => {
  const actions: { label: string; action: RowAction }[] = [];
  if (pricing) {
    if (canPrice('price', activeTab.value)) actions.push({ action: 'edit', label: '定价' });
  } else {
    if (hasSlabAction(row.status, 'detail')) actions.push({ action: 'detail', label: '详情' });
    if (row.status === 'selling' && hasSlabAction('selling', 'off-shelf')) actions.push({ action: 'offShelf', label: '下架' });
  }
  return actions;
};
const handleTabChange = () => {
  selectedKeys.value = [];
  ensureCurrentPage();
};
const handleSearch = () => {
  Object.assign(currentAppliedFilter.value, currentFilter.value);
  currentPagination.value.current = 1;
};
const handleReset = () => {
  Object.assign(currentFilter.value, makeFilterState());
  handleSearch();
};
const ensureCurrentPage = () => {
  if (currentPagination.value.current > pageCount.value) {
    currentPagination.value.current = pageCount.value;
  }
};
const toggleRow = (id: number, checked: boolean) => {
  if (checked) {
    selectedKeys.value = Array.from(new Set([...selectedKeys.value, id]));
  } else {
    selectedKeys.value = selectedKeys.value.filter((item) => item !== id);
  }
};
const toggleCurrentPage = (checked: boolean) => {
  if (checked) {
    selectedKeys.value = Array.from(new Set([...selectedKeys.value, ...currentPageIds.value]));
    return;
  }
  selectedKeys.value = selectedKeys.value.filter((id) => !currentPageIds.value.includes(id));
};
const activeConfigurationForLevel = (storeLevelId: number) =>
  markupConfigurations.value.find((item) => item.storeLevelId === storeLevelId);
const hasActivePriceConfiguration = (levelId: number) => activeConfigurationForLevel(levelId)?.priceCoefficient != null;
const markProductPriceManual = (levelId: number) => {
  const editor = productForm.markupPrices[levelId];
  if (!editor) return;
  editor.priceSource = 'manual';
  editor.sourceConfigurationId = undefined;
};
const toggleProductPriceSource = (levelId: number) => {
  if (saving.value) return;
  if (productForm.markupPrices[levelId]?.priceSource === 'auto') markProductPriceManual(levelId);
  else restoreProductAutoPrice(levelId);
};
const calculateProductPrice = (configurationId: number) => {
  const cost = toNumber(productForm.cost);
  const editor = productForm.markupPrices[configurationId];
  const ratio = toNumber(editor?.ratio ?? '');
  if (!editor || !isValidSalesNumber(productForm.cost, 0) || !isValidSalesNumber(editor.ratio, 0)) return;
  editor.price = formatPrice(guideAmount(cost, ratio));
  clearSalesFieldError(`markupPrices.${configurationId}.price`);
};
const calculateProductRatio = (configurationId: number) => {
  const cost = toNumber(productForm.cost);
  const editor = productForm.markupPrices[configurationId];
  const price = toNumber(editor?.price ?? '');
  if (!editor || !isValidSalesNumber(productForm.cost, 0) || !isValidSalesNumber(editor.price, 0) || !cost) return;
  editor.ratio = supplyRate(price, cost);
};
const calculateGuidePrice = () => {
  const cost = toNumber(productForm.cost);
  const ratio = toNumber(productForm.guideRatio);
  if (!isValidSalesNumber(productForm.cost, 0) || !isValidSalesNumber(productForm.guideRatio, 0)) return;
  const configured = guidePriceSettingCoefficient.value;
  const following = productForm.guidePriceSource === 'auto' && configured != null && formatRatio(configured) === formatRatio(ratio);
  productForm.guidePrice = formatPrice(guideAmount(cost, following ? configured : ratio));
  clearSalesFieldError('guidePrice');
};
const toggleGuidePriceSource = () => {
  if (saving.value) return;
  if (productForm.guidePriceSource === 'auto') {
    productForm.guidePriceSource = 'manual';
  } else if (guidePriceSettingCoefficient.value != null) {
    productForm.guidePriceSource = 'auto';
    productForm.guideRatio = formatRatio(guidePriceSettingCoefficient.value);
    calculateGuidePrice();
  }
};
const calculateGuideRatio = () => {
  const cost = toNumber(productForm.cost);
  const price = toNumber(productForm.guidePrice);
  if (!isValidSalesNumber(productForm.cost, 0) || !isValidSalesNumber(productForm.guidePrice, 0)) return;
  if (!cost) return;
  productForm.guideRatio = supplyRate(price, cost);
};
const initializeProductMarkupPrices = (prices: SlabPrice[] = []) => {
  const existingById = new Map(prices.map((item) => [item.storeLevelId, item]));
  productForm.markupPrices = Object.fromEntries(
    salesPriceRows.value.map((item) => {
      const existing = existingById.get(item.id);
      const ratio = existing ? Number(existing.priceCoefficient) : item.priceCoefficient;
      return [
        item.id,
        {
          ratio: ratio == null ? '' : formatRatio(ratio),
          price: existing ? String(existing.price) : '',
          priceSource: existing?.priceSource ?? item.priceSource ?? 'manual',
          sourceConfigurationId: existing?.sourceConfigurationId ?? item.sourceConfigurationId,
        },
      ];
    }),
  );
};
const restoreProductAutoPrice = (storeLevelId: number) => {
  const configuration = activeConfigurationForLevel(storeLevelId);
  const editor = productForm.markupPrices[storeLevelId];
  if (!configuration || configuration.priceCoefficient == null || !editor) return;
  editor.ratio = formatRatio(Number(configuration.priceCoefficient));
  editor.priceSource = 'auto';
  editor.sourceConfigurationId = configuration.id;
  calculateProductPrice(storeLevelId);
};
const buildPriceRows = (row: SlabItem): DrawerPriceRow[] =>
  buildSlabPriceRows(row, 'detail', publishOptions.storeLevels, markupConfigurations.value);
const openTableImage = (row: SlabItem) => {
  if (!row.image) return;
  uploadPreviewTitle.value = `${row.name} - 商品主图`;
  uploadPreviewUrl.value = row.image;
  uploadPreviewType.value = 'image';
  uploadPreviewDialogVisible.value = true;
};
const openMediaPreview = (media: DetailMediaItem) => {
  if (!media.url) return;
  uploadPreviewTitle.value = `${detailDrawerRow.value?.name ?? '大板'} - ${media.label}`;
  uploadPreviewUrl.value = media.url;
  uploadPreviewType.value = media.type;
  uploadPreviewDialogVisible.value = true;
};
const openOperationLogMediaPreview = (media: OperationLogMediaValue, title: string) => {
  if (!media.url) return;
  uploadPreviewTitle.value = media.message ? `${title}（${media.message}）` : title;
  uploadPreviewUrl.value = media.url;
  uploadPreviewType.value = media.mediaType;
  uploadPreviewDialogVisible.value = true;
};
const detailRequest = useContentRequest();
const detailIndicator = detailRequest.indicator;
const openDetailDrawer = async (row: SlabItem) => {
  const request = detailRequest.start();
  try {
    const latest = toSlabItem(await getSlabDetail(row.id));
    if (!request.current()) return;
    detailDrawerRow.value = latest;
    const savedLevels = new Set(latest.markupPrices?.map((price) => price.storeLevelId));
    detailPriceRows.value = buildPriceRows(latest).map((row) =>
      row.configurationId != null && !savedLevels.has(row.configurationId)
        ? { ...row, price: '待补价', priceSource: undefined }
        : row,
    );
    detailDrawerVisible.value = true;
  } catch (error) {
    if (request.current()) adminFeedback.error(error instanceof Error ? error.message : '大板详情加载失败，请重试');
  } finally {
    request.finish();
  }
};
const openProductEditor = async (row: SlabItem) => {
  const request = preparation.start();
  try {
    const [latest, options, configurations] = await Promise.all([
      pricingApi.detail(row.id),
      getSlabPublishOptions(),
      listSlabMarkupConfigurationOptions(),
    ]);
    if (!request.current()) return;
    Object.assign(publishOptions, options);
    markupConfigurations.value = configurations;
    openProductDialog(upsertSlabItem(latest));
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : '大板资料加载失败，请重试');
  } finally {
    request.finish();
  }
};
const closeDetailDrawer = () => {
  detailRequest.cancel();
  detailDrawerVisible.value = false;
  detailDrawerRow.value = null;
  detailPriceRows.value = [];
};
const resetProductForm = () => {
  Object.assign(productForm, makeProductForm());
  initializeProductMarkupPrices();
};
const fillProductForm = (row: SlabItem) => fillSlabProductForm(row, productForm, initializeProductMarkupPrices);
const openProductDialog = (row: SlabItem) => {
  productPriceSubmitted.value = false;
  productPriceSession.value += 1;
  productTab.value = 'images';
  editingRowId.value = row.id;
  resetProductForm();
  Object.keys(uploadPreviews).forEach((key) => {
    const uploadKey = key as UploadItemKey;
    const videoUrl = uploadPreviews[uploadKey]?.videoUrl;
    if (videoUrl?.startsWith('blob:')) URL.revokeObjectURL(videoUrl);
    delete uploadPreviews[uploadKey];
  });
  uploadPreviewDialogVisible.value = false;
  uploadPreviewTitle.value = '';
  uploadPreviewUrl.value = '';
  uploadPreviewType.value = 'image';
  invalidMeasurementFields.clear();
  fillProductForm(row);
  if (row?.image) {
    uploadPreviews.main = { name: '商品主图', mediaId: row.mainImageMediaId, url: row.image };
  }
  if (row?.scanImageUrl) {
    uploadPreviews.scan = { name: '扫描图', mediaId: row.scanImageMediaId, url: row.scanImageUrl };
  }
  if (row?.designImageUrl) {
    uploadPreviews.design = { name: '设计图', mediaId: row.designImageMediaId, url: row.designImageUrl };
  }
  if (row?.videoUrl) {
    uploadPreviews.video = {
      name: '商品视频',
      videoMediaId: row.videoMediaId,
      videoUrl: row.videoUrl,
      coverMediaId: row.videoCoverMediaId,
      coverUrl: row.videoCoverUrl,
    };
  }
  productDialogVisible.value = true;
};
const closeProductDialog = () => {
  productDialogVisible.value = false;
  salesFormRef.value?.clearValidate();
};
const clearSalesFieldError = (field: string) => {
  salesFormRef.value?.clearValidate([field]);
};
const clearSalesNumberFieldError = (field: string, value: unknown, minimum: number) => {
  if (!String(value ?? '').trim() || isValidSalesNumber(value, minimum)) clearSalesFieldError(field);
};
const handleGuideRatioChange = (_value?: unknown, context?: SalesNumberChangeContext) => {
  if (context?.type === 'props') return;
  clearSalesNumberFieldError(guideRatioFieldName.value, productForm.guideRatio, 0);
  calculateGuidePrice();
};
const handleGuidePriceChange = (_value?: unknown, context?: SalesNumberChangeContext) => {
  if (context?.type === 'props') return;
  if (String(productForm.guidePrice ?? '').trim()) clearSalesFieldError(guidePriceFieldName.value);
  calculateGuideRatio();
};
const handlePartnerRatioChange = (configurationId: number, _value?: unknown, context?: SalesNumberChangeContext) => {
  if (context?.type === 'props') return;
  clearSalesNumberFieldError(
    `markupPrices.${configurationId}.ratio`,
    productForm.markupPrices[configurationId]?.ratio,
    0,
  );
  calculateProductPrice(configurationId);
};
const handlePartnerPriceChange = (configurationId: number, _value?: unknown, context?: SalesNumberChangeContext) => {
  if (context?.type === 'props') return;
  const field = `markupPrices.${configurationId}.price`;
  if (String(productForm.markupPrices[configurationId]?.price ?? '').trim()) clearSalesFieldError(field);
  calculateProductRatio(configurationId);
};
const productErrorLocation = {
  reveal: (field: HTMLElement) => {
      const key = field.closest('[id^="slab-product-"]')?.id.replace('slab-product-', '');
      if (key === 'images' || key === 'base' || key === 'sales') productTab.value = key;
    },
};
const rejectProductForm = () => rejectFormSubmission(productLayoutRef.value, productErrorLocation);
const productErrors = useBoundServerFields(productDialogVisible, productLayoutRef, () => ({
  guidePrice: productForm.guidePrice,
  guidePriceCoefficient: productForm.guideRatio,
  ...Object.fromEntries(Object.entries(productForm.markupPrices).flatMap(([id, row]) => [
    [`markupPrices.${id}.priceCoefficient`, row.ratio], [`markupPrices.${id}.price`, row.price],
  ])),
 }), productErrorLocation);
const handleProductSubmit = async () => {
  productPriceSubmitted.value = true;
  const editingItem = tableData.value.find((item) => item.id === editingRowId.value);
  if (!editingItem) return;
  const validPrices =
    isValidSalesNumber(productForm.cost, 0) &&
    ((!productForm.guideRatio && !productForm.guidePrice) ||
      (isValidSalesNumber(productForm.guideRatio, 0) && isValidSalesNumber(productForm.guidePrice, 0)));
  if (!canEditSlab(editingItem) || saving.value) return;
  const hasGuide = !!(productForm.guideRatio || productForm.guidePrice);
  const levels = salesPriceRows.value.filter(({ id }) => {
    const entry = productForm.markupPrices[id];
    // A suggested default coefficient without an amount is not an entered price.
    return entry && (entry.price || (entry.ratio && entry.priceSource === 'manual'));
  });
  const validLevels = levels.every(({ id }) => {
    const price = productForm.markupPrices[id];
    return isValidSalesNumber(price.ratio, 0) && isValidSalesNumber(price.price, 0);
  });
  if (!validPrices || !validLevels || (!hasGuide && !levels.length)) return rejectProductForm();
  const payload = buildSlabPriceUpdate(editingItem, productForm, levels, guidePriceSettingCoefficient.value);
  if (!hasGuide || levels.length !== salesPriceRows.value.length) {
    if (editingItem.price.cost === '' || Number(editingItem.price.cost) !== payload.costPrice) return rejectProductForm();
    const guideChanged = hasGuide && (editingItem.price.guide === '' || Number(editingItem.price.guide) !== payload.guidePrice
      || editingItem.guidePriceCoefficient !== payload.guidePriceCoefficient
      || (editingItem.guidePriceSource ?? 'manual') !== payload.guidePriceSource);
    if (!guideChanged) {
      delete payload.guidePrice;
      delete payload.guidePriceSource;
      delete payload.guidePriceCoefficient;
    }
    payload.markupPrices = payload.markupPrices?.filter(price => {
      const saved = editingItem.markupPrices?.find(entry => entry.storeLevelId === price.storeLevelId);
      return !saved || saved.price !== price.price || saved.priceCoefficient !== price.priceCoefficient
        || (saved.priceSource ?? 'manual') !== price.priceSource;
    });
    if (!guideChanged && !payload.markupPrices?.length) return rejectProductForm();
  }
  const reportFieldError = productErrors.begin();
  saving.value = true;
  try {
    upsertSlabItem(await pricingApi.save(editingItem.id, payload));
    closeProductDialog();
    adminFeedback.actionSuccess({ action: '修改', target: editingItem.name });
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.actionError({ action: '保存', error, fallback: '请稍后重试', target: editingItem.name });
  } finally {
    saving.value = false;
  }
};
const openUploadPreview = (item: (typeof uploadItems)[number]) => {
  const preview = uploadPreviews[item.key];
  const previewUrl = preview?.videoUrl || preview?.url;
  if (!previewUrl) return;
  uploadPreviewTitle.value = item.title;
  uploadPreviewUrl.value = previewUrl;
  uploadPreviewType.value = preview?.videoUrl ? 'video' : 'image';
  uploadPreviewDialogVisible.value = true;
};
const rereadingItems = ref(0);
const itemIndicator = useDelayedLoading(() => rereadingItems.value > 0);
const refreshSlabItems = async (ids: number[]) => {
  rereadingItems.value++;
  try {
    const selected = new Set(ids);
    const records = await listSlabs();
    records.filter((record) => selected.has(record.id)).forEach(upsertSlabItem);
  } catch (error) {
    adminFeedback.actionError({ action: '加载大板数据', error, fallback: '请稍后重试' });
  } finally {
    rereadingItems.value--;
  }
};
const updateSlabStatus = async (id: number, status: SlabStatus | 'offShelf', reason?: string, detail?: string) => {
  const item = tableData.value.find((candidate) => candidate.id === id);
  if (!item) return;
  await updateSlabStatuses([id], status, reason, detail);
};
const updateSelectedSlabStatuses = async (status: SlabStatus | 'offShelf', reason?: string, detail?: string) => {
  const selectedIds = [...selectedKeys.value];
  await updateSlabStatuses(selectedIds, status, reason, detail);
};
const shelfBlockingMessage = (row: SlabItem) => {
  if (!row.mainImageMediaId || !row.scanImageMediaId || !row.designImageMediaId) {
    return '请完善大板图片后再上架';
  }
  if (
    !row.varietyId ||
    !row.originId ||
    !row.textureId ||
    !row.colorId ||
    !row.gradeId ||
    row.lengthMm == null ||
    row.widthMm == null ||
    row.thicknessMm == null
  ) {
    return '请完善大板基础信息后再上架';
  }
  if (!row.supplierId) return '请完善大板销售信息后再上架';
  if (!isValidSalesNumber(row.price.cost, 0) || !isValidSalesNumber(row.price.guide, 0)) {
    return '请完善大板价格后再上架';
  }
  if (!(row.markupPrices ?? []).length) {
    return '请完善全部大板价格后再上架';
  }
  return '';
};
const canStartShelf = (rows: SlabItem[]) => {
  const blockedRow = rows.find((row) => shelfBlockingMessage(row));
  if (!blockedRow) return true;
  const message = shelfBlockingMessage(blockedRow);
  adminFeedback.warning(rows.length > 1 ? `“${blockedRow.name}”：${message}` : message);
  return false;
};
const canStartAction = async (
  ids: number[],
  action: 'shelf' | 'offShelf' | 'restore' | 'delete' | 'purge' | 'clearRecycle',
  refreshRow?: SlabItem,
) => {
  return operations.check(`${action}:${ids.join(',')}`, async () => {
    const current = operations.capture();
    if (refreshRow) {
      await loadSlabs(current);
      if (!current()) return;
      const latest = tableData.value.find((item) => item.id === refreshRow.id);
      if (!latest) throw new OperationBlockedError('大板不存在或不可访问');

    }
    try {
      requireCondition(await checkSlabAction(ids, action));
    } catch (error) {
      if (current()) await loadSlabs(current).catch(() => undefined);
      throw error;
    }
  }, () => undefined);
};
const batchPriceVisible = ref(false);
const batchMode = ref<'amount' | 'coefficient'>('amount');
const batchDraft = ref<Record<string, string | number>>({});
const batchErrors = ref<Record<string, string>>({});
const batchFields = computed(() => [
  { key: 'guide', label: '指导价' },
  ...publishOptions.storeLevels.map(level => ({ key: String(level.id), label: level.label + '合作价' })),
]);
const clearBatchPrices = () => {
  batchDraft.value = {};
  batchErrors.value = {};
};
const saveBatchPrice = async () => {
  if (saving.value || !pricing || !selectedKeys.value.length) return;
  batchErrors.value = {};
  const entries = batchFields.value.filter(field => String(batchDraft.value[field.key] ?? '').trim());
  if (!entries.length) {
    batchErrors.value.guide = '请至少填写一项价格或系数';
    return;
  }
  const levels: Record<string, number> = {};
  let guide: number | undefined;
  for (const { key } of entries) {
    const value = Number(batchDraft.value[key]);
    if (!Number.isFinite(value) || value < 0 || (key !== 'guide' && value === 0)) {
      batchErrors.value[key] = key === 'guide' ? '请输入非负数' : '请输入大于0的数字';
    } else if (key === 'guide') guide = value;
    else levels[key] = value;
  }
  if (Object.keys(batchErrors.value).length) return;
  const mode = batchMode.value;
  const selected = tableData.value.filter(row => selectedKeys.value.includes(row.id) && canBatchSlab(row));
  if (selected.length !== selectedKeys.value.length) return adminFeedback.warning('所选大板的定价权限已变化，请重新选择');
  const current = operations.capture();
  const failures: string[] = [];
  saving.value = true;
  try {
    for (const row of selected) {
      try {
        if (!current()) return;
        const updated = await pricingApi.save(row.id, { cost: row.price.cost === '' ? null : Number(row.price.cost), mode, guide, levels }, true);
        if (!current()) return;
        upsertSlabItem(updated);
      } catch (error) {
        failures.push(row.id + ' ' + (error instanceof Error ? error.message : '定价失败'));
      }
    }
    if (!current()) return;
    batchPriceVisible.value = false;
    selectedKeys.value = [];
    if (failures.length) adminFeedback.warning('定价成功 ' + (selected.length - failures.length) + ' 片。' + failures.join('、'));
    else adminFeedback.success('批量定价成功');
  } finally {
    saving.value = false;
  }
};
const handleBatchAction = async (action: BatchAction) => {
  if (saving.value) return;
  if (action === 'batchPrice') {
    if (!selectedKeys.value.length || !pricing || !tableData.value.some(row => selectedKeys.value.includes(row.id) && canBatchSlab(row))) return;
    clearBatchPrices();
    batchPriceVisible.value = true;
    return;
  }
  if (action === 'batchDelete') {
    if (!selectedKeys.value.length) {
      adminFeedback.warning('请先选择大板');
      return;
    }
    openConfirm('batchDelete', null, '是否批量删除所选大板？删除成功的商品将进入回收站。');
    return;
  }
  if (action === 'batchShelf') {
    if (!selectedKeys.value.length) {
      adminFeedback.warning('请先选择大板');
      return;
    }
    openConfirm('batchShelf', null, '是否批量上架所选大板？');
    return;
  }
  if (action === 'batchOffShelf') {
    if (!selectedKeys.value.length) {
      adminFeedback.warning('请先选择大板');
      return;
    }
    if (!(await canStartAction([...selectedKeys.value], 'offShelf'))) return;
    openReasonDialog('offShelf', null, true);
    return;
  }
  if (action === 'batchRestore') {
    if (!selectedKeys.value.length) {
      adminFeedback.warning('请先选择大板');
      return;
    }
    if (!(await canStartAction([...selectedKeys.value], 'restore'))) return;
    openConfirm('batchRestore', null, '是否批量放回到仓库？');
    return;
  }
  if (action === 'batchPurge') {
    if (!selectedKeys.value.length) {
      adminFeedback.warning('请先选择大板');
      return;
    }
    if (!(await canStartAction([...selectedKeys.value], 'purge'))) return;
    openConfirm('batchPurge', null, '彻底删除后无法恢复，是否批量彻底删除所选大板？');
    return;
  }
  if (!(await canStartAction([], 'clearRecycle'))) return;
  openConfirm('clearRecycle', null, '清空后所有回收站大板将无法恢复，是否清空回收站？');
};
const handleRowAction = async (action: RowAction, row: SlabItem) => {
  operations.select(`${action}:${row.id}`);
  const current = operations.capture();
  if (action === 'shelf' || action === 'offShelf' || action === 'restore' || action === 'delete' || action === 'purge') {
    if (!(await canStartAction([row.id], action, row)) || !current()) return;
    row = tableData.value.find((item) => item.id === row.id) ?? row;
  } else {
    await loadSlabs();
    if (!current()) return;
    const latest = tableData.value.find((item) => item.id === row.id);
    if (!latest) return;
    row = latest;
  }
  if (action === 'detail') void openDetailDrawer(row);
  if (action === 'edit') void openProductEditor(row);
  if (action === 'shelf' && canStartShelf([row])) openConfirm('shelf', row, `是否上架大板“${row.name}”？`);
  if (action === 'delete') {
    openConfirm('delete', row, `删除后大板将进入回收站，是否删除大板“${row.name}”？`);
  }
  if (action === 'restore') openConfirm('restore', row, `是否放回仓库“${row.name}”？`);
  if (action === 'purge') openConfirm('purge', row, `彻底删除后无法恢复，是否彻底删除大板“${row.name}”？`);
  if (action === 'offShelf') openReasonDialog('offShelf', row);
};
const openConfirm = (type: ConfirmType, row: SlabItem | null, content: string) => {
  confirmState.type = type;
  confirmState.row = row;
  confirmState.content = content;
  confirmDialogVisible.value = true;
};
const closeConfirmDialog = () => {
  confirmDialogVisible.value = false;
  confirmState.row = null;
};
const handleConfirmSubmit = async () => {
  if (saving.value) return;
  const type = confirmState.type;
  const row = confirmState.row;
  const selectedCount = selectedKeys.value.length;
  const recycleIds = tableData.value.filter((item) => item.status === 'recycle').map((item) => item.id);
  const selectedIdsBeforeWrite = [...selectedKeys.value];
  let refreshList = false;
  saving.value = true;
  try {
    if (type === 'shelf' && row) await updateSlabStatus(row.id, 'selling');
    if (type === 'delete' && row) {
      await removeSlab(row.id);
    }
    if (type === 'restore' && row) await updateSlabStatus(row.id, 'warehouse');
    if (type === 'batchRestore') {
      await updateSelectedSlabStatuses('warehouse');
    }
    if (type === 'batchShelf' || type === 'batchDelete') {
      const ids = [...selectedKeys.value];
      batchOperation.value = type === 'batchDelete' ? '删除' : '上架';
      try {
        batchShelfResult.value =
          type === 'batchDelete' ? await deleteProductsBatch('slabs', ids) : await batchShelfProducts('slabs', ids);
      } catch (error) {
        adminFeedback.error(batchRequestError(error, batchOperation.value));
        return;
      }
      selectedKeys.value = [];
      ids.forEach((id) => delete shelfErrors[id]);
      closeConfirmDialog();
      batchShelfResultVisible.value = true;
      await loadSlabs();
      ensureCurrentPage();
      return;
    }
    if (type === 'purge' && row) {
      await deleteSlab(row.id);
      tableData.value = tableData.value.filter((item) => item.id !== row.id);
      refreshList = true;
    }
    if (type === 'batchPurge') {
      const selectedIds = [...selectedKeys.value];
      await deleteSlabs(selectedIds);
      const deletedIds = new Set(selectedIds);
      tableData.value = tableData.value.filter((item) => !deletedIds.has(item.id));
      refreshList = true;
    }
    if (type === 'clearRecycle') {
      await clearRecycleSlabs();
      tableData.value = tableData.value.filter((item) => item.status !== 'recycle');
      refreshList = true;
    }
    selectedKeys.value = [];
    ensureCurrentPage();
    closeConfirmDialog();
    if (type === 'delete' && row) adminFeedback.deleted(row.name);
    else if (type === 'shelf' && row) adminFeedback.actionSuccess({ action: '上架', target: row.name });
    else if (type === 'restore' && row) adminFeedback.actionSuccess({ action: '放回仓库', target: row.name });
    else if (type === 'batchRestore') {
      adminFeedback.actionSuccess({ action: '批量放回到仓库', target: `${selectedCount} 个大板` });
    } else if (type === 'purge' && row) {
      adminFeedback.actionSuccess({ action: '彻底删除', target: row.name });
    } else if (type === 'batchPurge') {
      adminFeedback.actionSuccess({ action: '批量彻底删除', target: `${selectedCount} 个大板` });
    } else if (type === 'clearRecycle') {
      adminFeedback.actionSuccess({ action: '清空回收站', target: `${recycleIds.length} 个大板` });
    }
    if (refreshList) await loadSlabs();
    else if (row && (type === 'delete' || type === 'shelf' || type === 'restore')) await refreshSlabItems([row.id]);
    else if (type === 'batchRestore') await refreshSlabItems(selectedIdsBeforeWrite);
  } catch (error) {
    await loadSlabs();
    const isBatchAction = type === 'batchShelf' || type === 'batchRestore' || type === 'batchPurge';
    adminFeedback.actionError({
      action: confirmAction.value,
      error,
      fallback: '请稍后重试',
      target: row?.name || (isBatchAction ? `${selectedCount} 个大板` : undefined),
    });
  } finally {
    saving.value = false;
  }
};
const openReasonDialog = (type: 'deleteExternal' | 'offShelf', row: SlabItem | null, isBatch = false) => {
  reasonState.type = type;
  reasonState.row = row;
  reasonState.isBatch = isBatch;
  reasonForm.reason = '';
  reasonForm.detail = '';
  reasonDialogVisible.value = true;
  nextTick(() => reasonFormRef.value?.clearValidate());
};
const closeReasonDialog = () => {
  reasonDialogVisible.value = false;
  reasonState.row = null;
  reasonState.isBatch = false;
  reasonFormRef.value?.clearValidate();
};
const openOffShelfHistory = (row: SlabItem) => {
  offShelfHistoryTooltips[row.id] = false;
  offShelfHistoryRow.value = row;
  offShelfHistoryVisible.value = true;
};
const closeOffShelfHistory = () => {
  offShelfHistoryVisible.value = false;
  offShelfHistoryRow.value = null;
};
const beginReasonFeedback = useServerFieldValidation(
  () => reasonDialogVisible.value, reasonFormRef, () => ({ ...reasonForm }),
);
const handleReasonSubmit = async () => {
  const reportFieldError = beginReasonFeedback();
  if (!reasonForm.reason) {
    await reasonFormRef.value?.validate({ trigger: 'submit', showErrorMessage: true });
    return rejectFormSubmission(reasonFormRef.value);
  }
  const validation = await reasonFormRef.value?.validate({ trigger: 'submit', showErrorMessage: true });
  if (validation !== true) {
    return rejectFormSubmission(reasonFormRef.value);
  }
  if (reasonState.type === 'offShelf' && reasonState.isBatch) {
    const selectedCount = selectedKeys.value.length;
    saving.value = true;
    try {
      const result = await pricingApi.withdraw(selectedKeys.value, reasonForm.reason, reasonForm.detail.trim());
      selectedKeys.value = [];
      closeReasonDialog();
      if (result.failureCount) adminFeedback.warning(result.failures.map(f => f.id + ' ' + f.reason).join('、'));
      else adminFeedback.actionSuccess({ action: '批量下架', target: `${selectedCount} 个大板` });
      await loadSlabs();
      ensureCurrentPage();
    } catch (error) {
      if (await reportFieldError(error)) return;
      await loadSlabs();
      adminFeedback.actionError({
        action: '批量下架',
        error,
        fallback: '请稍后重试',
        target: `${selectedCount} 个大板`,
      });
    } finally {
      saving.value = false;
    }
    return;
  }
  if (reasonState.type === 'offShelf' && reasonState.row) {
    saving.value = true;
    try {
      await updateSlabStatus(reasonState.row.id, 'offShelf', reasonForm.reason, reasonForm.detail.trim() || undefined);
      const targetName = reasonState.row.name;
      closeReasonDialog();
      adminFeedback.actionSuccess({ action: '下架', target: targetName });
      await loadSlabs();
      ensureCurrentPage();
    } catch (error) {
      if (await reportFieldError(error)) return;
      await loadSlabs();
      adminFeedback.actionError({
        action: '下架',
        error,
        fallback: '请稍后重试',
        target: reasonState.row.name,
      });
    } finally {
      saving.value = false;
    }
    return;
  }
  if (reasonState.type === 'deleteExternal' && reasonState.row) {
    const row = reasonState.row;
    saving.value = true;
    try {
      await removeSlab(row.id, {
        reason: reasonForm.reason.trim(),
        detail: reasonForm.detail.trim(),
      });
      tableData.value = tableData.value.filter((item) => item.id !== row.id);
      ensureCurrentPage();
      closeReasonDialog();
      adminFeedback.actionSuccess({ action: '删除', target: row.name });
    } catch (error) {
      if (await reportFieldError(error)) return;
      await loadSlabs();
      adminFeedback.actionError({ action: '删除', error, fallback: '请稍后重试', target: row.name });
    } finally {
      saving.value = false;
    }
  }
};
operations.onInvalidate(closeConfirmDialog);

const contentLoading = useDelayedLoading(() => Boolean(loading.value));

const { pending: handleReasonSubmitPending, run: handleReasonSubmitOnce } = usePendingAction(handleReasonSubmit);
const handleReasonSubmitButton = useDialogLoading(() => reasonDialogVisible.value, () => dialogButtonProps(
          'off-shelf',
          operationConfirmation(reasonState.type === 'deleteExternal' ? '删除' : '下架', reasonState.isBatch), { loading: handleReasonSubmitPending.value }));
</script>

<style scoped src="../shared/index.css"></style>

<style scoped>
@media (max-width: 1400px) {
  .ops-slab-summary :deep(.t-descriptions__body .t-descriptions__label) {
    width: 11%;
  }
}
</style>
