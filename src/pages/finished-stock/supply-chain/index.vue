<template>
  <div class="admin-layout">
    <AdminTopNav />
    <div class="admin-shell">
      <AdminSideMenu />
      <main class="page zdm-admin-responsive-page" :class="{ 'page--form': formPageVisible }">
        <div v-if="formPageVisible" ref="formAnchorSlot" :style="{ height: `${formAnchorHeight}px` }">
          <AdminSectionCard class="form-anchor-card" :style="formAnchorStyle">
            <nav ref="formAnchorNav" class="form-anchor-nav" aria-label="商品信息分区导航">
              <t-space size="large">
                <t-link
                  v-for="section in formSections"
                  :key="section.key"
                  hover="color"
                  data-button-control="section-navigation"
                  :href="`#finished-product-${section.key}`"
                  :theme="activeFormSection === section.key ? 'primary' : 'default'"
                  :aria-current="activeFormSection === section.key ? 'location' : undefined"
                  @click.prevent="scrollToFormSection(section.key)"
                >
                  {{ section.label }}
                </t-link>
              </t-space>
            </nav>
          </AdminSectionCard>
        </div>
        <AdminListToolbar v-if="!formPageVisible && !finishedTabs.length" :has-auxiliary="canViewOperationLogs"
          ><template #auxiliary>
            <t-button :theme="buttonTheme('logs')" variant="outline" @click="operationLogsVisible = true"
              >操作日志</t-button
            >
          </template></AdminListToolbar
        >
        <template v-if="!formPageVisible && finishedTabs.length">
          <AdminListLayout v-if="finishedTabs.length" class="finished-list-layout">
            <template #toolbar>
              <div class="list-controls">
                <t-tabs
                  v-if="showFinishedTabRail"
                  :value="activeTab"
                  class="status-tabs"
                  @change="
                    activeTab = String($event) as StockTab;
                    handleTabChange();
                  "
                >
                  <t-tab-panel
                    v-for="tab in finishedTabs.map((tab) => ({ value: tab.value, label: tabLabel(tab) }))"
                    :key="tab.value"
                    :value="tab.value"
                    :label="tab.label"
                  />
                </t-tabs>
                <t-form class="zdm-admin-filter-form zdm-standard-query" label-width="80px" :data="currentFilter" colon>
                  <div class="filter-row">
                    <div class="filter-fields">
                      <t-form-item label="商品">
                        <t-input
                          :value="currentFilter.keyword"
                          clearable
                          data-query-search-scope="商品名称/ID"
                          placeholder="请输入商品名称/ID"
                          @change="updateManagementListFilter('keyword', String($event || ''))"
                          @enter="handleSearch()"
                        />
                      </t-form-item>
                      <t-form-item label="商品分类"
                        ><t-select-input
                          :value="currentFilter.category"
                          :value-display="currentFilter.category?.split(' / ').at(-1)"
                          :popup-visible="categoryFilterVisible"
                          :popup-props="{
                            placement: 'bottom-left',
                            overlayInnerStyle: { width: 'auto' },
                            popperOptions: { modifiers: [{ name: 'flip', enabled: false }] },
                          }"
                          clearable
                          placeholder="请选择"
                          @popup-visible-change="categoryFilterVisible = $event"
                          @clear="currentFilter.category = ''"
                        >
                          <template #suffixIcon
                            ><t-icon :name="categoryFilterVisible ? 'chevron-up' : 'chevron-down'"
                          /></template>
                          <template #panel>
                            <t-cascader-panel
                              v-if="categoryFilterVisible"
                              :value="''"
                              :options="categoryCascaderOptions"
                              :check-strictly="false"
                              trigger="hover"
                              @change="handleCategoryFilterChange"
                            />
                          </template> </t-select-input
                      ></t-form-item>
                      <t-form-item label="供应商">
                        <t-select
                          :value="currentFilter.supplier"
                          clearable
                          placeholder="请选择供应商"
                          @change="updateManagementListFilter('supplier', String($event || ''))"
                        >
                          <t-option v-for="item in supplierOptions" :key="item" :label="item" :value="item" />
                        </t-select>
                      </t-form-item>
                    <t-form-item label="定价状态">
                      <t-select v-model="currentFilter.pricingStatus" clearable placeholder="请选择定价状态">
                        <t-option value="" label="全部" />
                        <t-option value="pending" label="待定价" />
                        <t-option value="priced" label="已定价" />
                      </t-select>
                    </t-form-item>
                  </div>
                    <div class="filter-actions">
                      <t-button :theme="buttonTheme('search')" @click="handleSearch()">
                        <template #icon><t-icon name="search" /></template>查询
                      </t-button>
                      <t-button :theme="buttonTheme('reset')" variant="base" @click="handleReset()">
                        <template #icon><t-icon name="refresh" /></template>重置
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
                    v-for="action in managementToolbarActions"
                    :key="action.id"
                    :theme="buttonTheme(buttonFunctionFor('stock', action.id))"
                    :variant="action.variant"
                    :class="action.className"
                    :disabled="action.disabled"
                    @click="handleBatchAction(action.id as BatchAction)"
                  >
                    <template v-if="action.icon" #icon><t-icon :name="action.icon" /></template>
                    {{ action.label }} </t-button
                  ><template #auxiliary
                    ><t-button
                      v-if="canViewOperationLogs"
                      :theme="buttonTheme('logs')"
                      variant="outline"
                      @click="operationLogsVisible = true"
                      >操作日志</t-button
                    ></template
                  ></AdminListToolbar
                >
              </div>
            </template>
            <template #table>
                <FinishedRowWarnings :rows="pageData" :errors="shelfErrors" @close="(id) => delete shelfErrors[id]">
                  <t-table
                    :key="activeTab"
                    class="finished-stock-table"
                    :row-attributes="({ row }: { row: StockItem }) => shelfErrors[row.id] ? { 'data-shelf-error-id': row.id } : {}"
                    row-key="id"
                    :data="pageData"
                    :columns="columns"
                    :sort="tableSort"
                    :sort-icon="stateActivitySortIcon"
                    :loading="contentLoading || preparation.indicator.value"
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
                      <button
                        class="product-image preview-trigger"
                        type="button"
                        title="点击查看大图"
                        @click="openImagePreview(row)"
                      >
                        <img v-if="row.image" :src="row.image" :alt="row.name" />
                        <img v-else :src="defaultImage" alt="暂无商品图片" />
                      </button>
                    </template>
                    <template #product="{ row }">
                      <ProductListIdentity
                        :name="row.name"
                        :product-id="row.id"
                        :status="activeTab === 'all' ? row.status : undefined"
                      />
                    </template>
                    <template #supplier="{ row }">
                      <div class="tenant-cell">
                        <span>{{ row.supplier }}</span>
                        <!-- TODO(warehouse-management): 仓库模块补全后改为展示商品关联的真实仓库，当前临时显示平台仓。 -->
                        <span class="store-text">平台仓</span>
                      </div>
                    </template>
                    <template #createdAt="{ row }">{{ formatDateTime(row.createdAt) }}</template>
                    <template #warehouseEntry="{ row }"><WarehouseEntryInformation :entry="row" /></template>
                    <template #stateOperatorName="{ row }"
                      ><span>{{ row.stateOperatorName || '历史记录未记录' }}</span></template
                    >
                    <template #stateOperatedAt="{ row }">{{
                      row.stateOperatedAt ? formatDateTime(row.stateOperatedAt) : '历史记录未记录'
                    }}</template>
                    <template #operation="{ row }">
                      <div class="table-actions">
                        <t-link
                          v-for="action in managementRowButtons(row)"
                          :key="action.id"
                          :theme="buttonTheme(buttonFunctionFor('stock', action.id))"
                          hover="color"
                          :disabled="operations.pending(`${action.id}:${row.id}`)"
                          @click="handleManagementRowButton(action.id, row)"
                          ><template #prefix-icon>
                            <span class="row-loading-slot">
                              <t-loading v-if="operations.checkingIndicator(`${action.id}:${row.id}`)" size="small" />
                            </span>
                          </template>{{ action.label }}</t-link
                        >
                      </div>
                    </template>
                    <template #empty>
                      <div class="table-empty">暂无数据</div>
                    </template>
                  </t-table>
                </FinishedRowWarnings>
                </template
            >
            <template #pagination>
              <AdminPagination
                :current="currentPagination.current"
                :page-size="currentPagination.pageSize"
                :total="paginationTotal"
                :page-size-options="pageSizeOptions"
                @update:current="currentPagination.current = $event"
                @update:page-size="currentPagination.pageSize = $event"
              />
            </template>
          </AdminListLayout> </template
        ><template v-else-if="formPageVisible">
          <section ref="productFormRoot" class="form-shell">
            <AdminSectionCard class="form-heading-card" aria-label="发布商品信息">
              <div class="form-title-row">
                <div>
                  <h1>{{ formPageTitle }}</h1>
                  <div class="selected-category">
                    <t-form-item v-if="productFieldErrors.field('categoryId').status" v-bind="productFieldErrors.field('categoryId')">当前分类：{{ selectedCategoryPath }}</t-form-item>
                    <template v-else>当前分类：{{ selectedCategoryPath }}</template>
                    <t-button
                      v-if="formPageMode === 'create'"
                      :theme="buttonTheme('switch-category')"
                      size="small"
                      variant="outline"
                      @click="openCategoryDialog"
                      >切换分类</t-button
                    >
                  </div>
                </div>
                <t-button :theme="buttonTheme('back')" variant="base" @click="closeFormPage">
                  <template #icon><t-icon name="rollback" /></template>
                  返回列表
                </t-button>
              </div>
            </AdminSectionCard>
            <AdminSectionCard
              id="finished-product-description"
              class="form-section"
              aria-label="图文描述"
            >
              <h2 class="form-section-title">图文描述</h2>
              <t-form :data="productForm" label-width="100px" colon>
                <t-form-item label="商品主图" required-mark>
                  <t-space size="small" break-line align="start">
                    <AdminMediaUpload
                      v-for="index in mainImageUploadIndexes"
                      :key="index"
                      v-model="mainImageSlots[index]"
                      :title="index === 0 ? '封面图' : `商品主图${index + 1}`"
                      accept="image/*"
                      :error-message="index === 0 ? productFieldErrors.field('mainImageMediaIds').tips || (submitAttempted && !mainImageMedia ? '请上传图片' : '') : ''"
                      :upload="(file) => uploadProductMedia(file, 'image')"
                      @preview="openProductMediaPreview($event, 'image')"
                      @removed="releasePendingProductMedia"
                    />
                  </t-space>
                </t-form-item>
                <t-form-item label="商品视频" required-mark>
                  <AdminMediaUpload
                    v-model="videoMedia"
                    title="商品视频"
                    accept="video/*"
                    media-type="video"
                    :error-message="productFieldErrors.field('videoMediaId').tips || (submitAttempted && !videoMedia ? '请上传视频' : '')"
                    :upload="(file) => uploadProductMedia(file, 'video')"
                    @preview="openProductMediaPreview($event, 'video')"
                    @removed="releasePendingProductMedia"
                  />
                </t-form-item>
                <t-form-item
                  label="宝贝详情"
                  required-mark
                  v-bind="productFieldErrors.field('detail', requiredFieldFeedback(productForm.detail, '宝贝详情', submitAttempted))"
                >
                  <ProductRichEditor
                    v-model="productForm.detail"
                    :media-thumbnails="commodity.scope === 'finished'"
                    :class="{ 'required-content-error': requiredFieldStatus(productForm.detail) }"
                    :aria-invalid="Boolean(requiredFieldStatus(productForm.detail))"
                    :upload="uploadProductMedia"
                    :release="releasePendingProductMedia"
                    @uploading="detailMediaUploading = $event"
                  />
                </t-form-item>
              </t-form>
            </AdminSectionCard>

            <AdminSectionCard
              id="finished-product-base"
              class="form-section"
              aria-label="基础信息"
            >
              <h2 class="form-section-title">基础信息</h2>
              <t-form :data="productForm" label-width="100px" colon>
                <t-form-item label="商品名称" required-mark>
                  <t-input
                    v-model="productForm.name"
                    v-bind="productFieldErrors.field('name', requiredFieldFeedback(productForm.name, '商品名称', submitAttempted))"
                    clearable
                    placeholder="请输入商品名称"
                    :maxlength="60"
                  />
                </t-form-item>
              </t-form>
              <section class="product-attributes" aria-labelledby="product-attributes-title">
                <h3 id="product-attributes-title" class="product-attributes-title">
                  <span
                    v-if="attributeFields.some((field) => field.required)"
                    class="product-attributes-required"
                    aria-label="必填"
                    >*</span
                  >
                  商品属性：
                </h3>
                <div class="product-attributes-panel">
                  <t-form :data="productForm" label-align="top" :colon="false">
                    <div class="product-attributes-grid">
                      <t-form-item
                        v-for="field in attributeFields"
                        :key="field.key"
                        :label="field.label"
                        :required-mark="field.required"
                      >
                        <template #label
                          ><span class="product-attribute-label">{{ field.label }}</span></template
                        >
                        <t-select
                          v-if="field.type === 'select'"
                          v-model="productForm[field.key]"
                          v-bind="attributeFeedback(field, productForm[field.key], submitAttempted)"
                          clearable
                          :placeholder="controlPlaceholder(field.label, 'select')"
                        >
                          <t-option v-for="item in field.options" :key="item" :label="item" :value="item" />
                        </t-select>
                        <component
                          :is="field.valueType === 'number' ? DecimalInput : 't-input'"
                          v-else
                          v-model="productForm[field.key]"
                          :plain="true"
                          large-number
                          v-bind="attributeFeedback(field, productForm[field.key], submitAttempted)"
                          clearable
                          :placeholder="controlPlaceholder(field.label, 'input')"
                          @blur="productForm[field.key] = normalizeAttribute(field, productForm[field.key])"
                        />
                      </t-form-item>
                    </div>
                  </t-form>
                </div>
              </section>
              <t-form class="supplier-form" :data="productForm" label-width="100px" colon>
                <t-form-item label="供应商" required-mark>
                  <t-select
                    v-bind="productFieldErrors.field('supplierId', requiredFieldFeedback(productForm.supplier, '供应商', submitAttempted, true))"
                    v-model="productForm.supplier"
                    clearable
                    placeholder="请选择供应商"
                  >
                    <t-option v-for="item in supplierOptions" :key="item" :label="item" :value="item" />
                  </t-select>
                </t-form-item>
              </t-form>
            </AdminSectionCard>

            <AdminSectionCard id="finished-product-sales" class="form-section" aria-label="销售信息">
              <h2 class="form-section-title">销售信息</h2>
              <t-form :data="productForm" label-width="100px" colon>
                <t-form-item
                  label="销售规格"
                  required-mark
                  v-bind="
                    productFieldErrors.field('variants').status
                      ? productFieldErrors.field('variants')
                      : !specRows.length
                      ? fieldFeedback(submitAttempted, editingProduct ? '至少保留一个规格' : '请创建销售规格')
                      : salesSpecificationFeedback.field('specifications', [
                          confirmedSpecMode,
                          confirmedSpecDimensions,
                          specRows,
                        ])
                  "
                >
                  <t-space v-if="!salesSpecRows.length" align="center">
                    <span v-if="editingProduct?.firstShelved">暂无有效规格</span>
                    <t-button
                      :theme="buttonTheme('create')"
                      variant="outline"
                      @click="openSpecDialog"
                    >
                      <template #icon><t-icon name="add" /></template>
                      创建规格
                    </t-button>
                  </t-space>
                  <div
                    v-if="salesSpecRows.length"
                    ref="specTableElement"
                    class="spec-table-block spec-table-block--stable-feedback"
                  >
                    <t-table
                      row-key="id"
                      :class="{ 'inline-removed-spec-table': hasReactivatedSpecs || salesSpecRows.length > specRows.length }"
                      :data="salesSpecRows"
                      :columns="specColumns"
                      :row-class-name="removedSpecRowClass"
                      :row-attributes="removedSpecRowAttributes"
                      :rowspan-and-colspan="specRowspanAndColspan"
                      :table-content-width="specTableContentWidth"
                      :table-layout="specFixedLayout ? 'fixed' : 'auto'"
                      bordered
                      hover
                    >
                      <template #specText="{ row }">
                        <div class="spec-name-cell">
                          <SpecPicture list v-bind="listPicture(row, 'specText')" />
                          <t-input
                            v-if="row.reactivatedFromSkuId != null"
                            v-model="row.specText"
                            placeholder="请输入商品规格"
                            v-bind="requiredFieldFeedback(row.specText, '商品规格', specSubmitted)"
                          />
                          <span v-else>{{ row.specText || '-' }}</span>
                        </div>
                        <div class="spec-removed-label" v-if="row.removedSpec?.handled">
                          <t-tag theme="danger" variant="light" size="small">已删除</t-tag>
                        </div>
                      </template>
                      <template v-for="field in salesAttributeFields" :key="field.key" #[field.key]="{ row }">
                        <template v-if="displayLayeredFields.includes(field.key)">
                          <div class="spec-name-cell spec-value-inline">
                            <SpecPicture v-if="field.key === confirmedImageField" list
                              v-bind="listPicture(row, field.key)" />
                            <t-form-item
                              v-if="layeredSpecError(row.id, field.key)"
                              label-width="0"
                              v-bind="fieldFeedback(true, layeredSpecError(row.id, field.key))"
                            >
                              {{ row[field.key] || '-' }}
                            </t-form-item>
                            <span v-else>{{ row[field.key] || '-' }}</span>
                          </div>
                          <div class="spec-removed-label" v-if="row.removedSpec?.handled && field.key === displayLayeredFields.at(-1)">
                            <t-tag theme="danger" variant="light" size="small">已删除</t-tag>
                          </div>
                        </template>
                        <span v-else-if="row.removedSpec" class="readonly-spec-value">{{
                          row[field.key] || '-'
                        }}</span>
                        <t-select
                          v-else-if="field.type === 'select'"
                          v-model="row[field.key]"
                          clearable
                          v-bind="attributeFeedback(field, row[field.key], specSubmitted, row)"
                          :placeholder="controlPlaceholder(field.label, 'select')"
                        >
                          <t-option v-for="value in field.options" :key="value" :label="value" :value="value" />
                        </t-select>
                        <component
                          :is="field.valueType === 'number' ? DecimalInput : 't-input'"
                          v-else
                          v-model="row[field.key]"
                          :plain="true"
                          large-number
                          v-bind="attributeFeedback(field, row[field.key], specSubmitted, row)"
                          :placeholder="controlPlaceholder(field.label, 'input')"
                          @blur="row[field.key] = normalizeAttribute(field, row[field.key], row)"
                        />
                      </template>
                      <template v-for="field in archivedSalesFields" :key="field.key" #[field.key]="{ row }">
                        <div class="spec-name-cell spec-value-inline">
                          <SpecPicture v-if="field.key === confirmedImageField" list
                            v-bind="listPicture(row, field.key)" />
                          <span>{{ row[field.key] || '-' }}</span>
                        </div>
                        <div class="spec-removed-label" v-if="row.removedSpec?.handled && field.key === displayLayeredFields.at(-1)">
                          <t-tag theme="danger" variant="light" size="small">已删除</t-tag>
                        </div>
                      </template>
                      <template #cost="{ row }">
                        <span v-if="row.removedSpec" class="spec-readonly-cell">{{
                          historicalSpecPrice(row.cost, row.removedSpec)
                        }}</span>
                        <SpecPriceInput
                          v-else
                          v-model="row.cost"
                          class="decimal-input"
                          placeholder="请输入价格"
                          label="价格"
                          :submitted="specSubmitted && !isValidSourceSpecCost(row, editingProduct)"
                          :validation-deferred="newSpecsAwaitingSubmit"
                          @change="handleSpecCostChange(row, $event)"
                        />
                      </template>
                      <template #allowOversell="{ row }">
                        <span v-if="row.removedSpec" class="spec-readonly-cell">{{ row.allowOversell ? '是' : '否' }}</span>
                        <OversellChoice v-else v-model="row.allowOversell" :label="row.specText || [row.color, row.size].join(' ')" />
                      </template>
                      <template #quantity="{ row }">
                        <span v-if="row.removedSpec" class="spec-readonly-cell">{{ row.quantity ?? '-' }}</span>
                        <div v-else class="quantity-editor">
                          <DecimalInput
                            v-model="row.quantity"
                            :decimal-places="0"
                            theme="normal"
                            :min="0"
                            :status="specSubmitted && !isValidSourceSpecQuantity(row, editingProduct) ? 'error' : undefined"
                            :tips="
                              specSubmitted && !isValidSourceSpecQuantity(row, editingProduct)
                                ? String(row.quantity ?? '').trim()
                                  ? row.allowOversell ? '请输入非负整数' : '请输入大于0的整数'
                                  : '请输入数量'
                                : undefined
                            "
                            placeholder="请输入数量"
                          />
                        </div>
                      </template>
                      <template #operation="{ row }">
                        <div class="table-actions spec-row-action">
                          <template v-if="row.removedSpec">
                            <t-link v-if="row.skuId != null" theme="primary" hover="color" @click="reactivateSpec(row)">
                              启用
                            </t-link>
                          </template>
                          <t-button
                            v-else-if="row.reactivatedFromSkuId != null"
                            class="spec-row-cancel"
                            :theme="buttonTheme('cancel')"
                            variant="text"
                            size="small"
                            @click="cancelSpecReactivation(row)"
                          >取消</t-button>
                          <t-link v-else :theme="buttonTheme('delete')" hover="color" @click="deleteSpec(row.id)">删除</t-link>
                        </div>
                      </template>
                    </t-table>
                    <div v-if="!specRows.length" class="spec-table-actions">
                      <span>暂无有效规格</span>
                      <t-button :theme="buttonTheme('create')" variant="outline" @click="openSpecDialog">
                        <template #icon><t-icon name="add" /></template>
                        创建规格
                      </t-button>
                    </div>
                    <div v-else class="spec-table-actions">
                      <t-button
                        :theme="buttonTheme('batch-fill')"
                        variant="outline"
                        @click="openPriceDrawer"
                      >
                        <template #icon><t-icon name="edit" /></template>
                        批量填写
                      </t-button>
                      <t-button
                        :theme="buttonTheme('edit')"
                        variant="outline"
                        @click="openSpecDialog(true)"
                      >
                        <template #icon><t-icon name="setting" /></template>
                        编辑规格
                      </t-button>
                    </div>
                  </div>
                </t-form-item>
                <t-form-item label="总库存">
                  <t-input-number :model-value="totalStock" theme="normal" :min="0" disabled />
                </t-form-item>
                <t-form-item
                  v-if="formPageMode === 'create' && canSetShelfStatus"
                  label="上架"
                  v-bind="requiredFieldFeedback(productForm.shelfNow, '上架方式', submitAttempted, true)"
                  required-mark
                >
                  <t-radio-group v-model="productForm.shelfNow">
                    <t-radio value="now">立刻上架</t-radio>
                    <t-radio value="later">暂不上架</t-radio>
                  </t-radio-group>
                </t-form-item>
              </t-form>
            </AdminSectionCard>

            <AdminSectionCard class="form-submit-bar">
              <t-button data-loading-button :theme="buttonTheme('submit')" :disabled="saving" :loading="saveIndicator" @click="submitProductForm">
                <template #icon><t-icon name="check" /></template>
                {{ formConfirmationText(formPageMode === 'edit' ? 'edit' : 'create') }}
              </t-button>
              <t-button :theme="buttonTheme('cancel')" variant="base" @click="closeFormPage">取消</t-button>
            </AdminSectionCard>
          </section>
        </template>
      </main>
    </div>
    <AdminDialog
      v-model:visible="categorySwitchWarningVisible"
      :confirmation="operationConfirmation('切换分类')"
      confirm-function="switch-category"
      header="是否切换商品分类？"
      cancel-btn="取消"
      @confirm="confirmCategorySwitchWarning"
    >
      切换分类后，表单填写的内容将清空
    </AdminDialog>
    <AdminDialog
      v-model:visible="categoryDialogVisible"
      :confirmation="{ kind: 'navigation', action: 'select-category' }"
      confirm-function="switch-category"
      header="选择商品分类"
      width="920px"
      cancel-btn="取消"
      @confirm="confirmCategory"
      @cancel="closeCategoryDialog"
      @close="closeCategoryDialog"
    >
      <div class="category-picker" data-testid="finished-category-picker">
        <div v-for="(column, columnIndex) in categoryPickerColumns" :key="columnIndex" class="category-column">
          <div class="category-column-title">第{{ columnIndex + 1 }}级分类</div>
          <div class="category-option-list">
            <button
              v-for="item in column"
              :key="item.id"
              type="button"
              :class="['category-option', categoryPickerSelection[columnIndex] === item.id && 'active']"
              @click="selectCategory(columnIndex, item.id)"
            >
              <span>{{ item.name }}</span>
              <t-icon v-if="hasCategoryChildren(item.id)" name="chevron-right" />
            </button>
            <t-empty v-if="column.length === 0" description="请先选择上级分类" />
          </div>
        </div>
      </div>
      <div v-if="categoryPickerPath" class="category-picker-path">已选择：{{ categoryPickerPath }}</div>
    </AdminDialog>
    <AdminDialog
      v-model:visible="specDialogVisible"
      :confirmation="{ kind: 'none' }"
      confirm-function="close"
      :header="specFormMode === 'edit' ? '编辑商品规格' : '创建商品规格'"
      width="920px"
      :footer="false"
      @close="closeSpecDialog"
    >
      <div ref="specFormRoot" class="spec-dialog">
        <t-radio-group :value="specMode" :disabled="specStructureLocked" @change="requestSpecModeChange">
          <t-radio value="single">单层展示：自定义填写规格</t-radio>
          <t-radio value="layered">分层展示：选择标准属性构建规格</t-radio>
        </t-radio-group>

        <t-alert v-if="specDraftError" data-form-error="true" theme="error" :message="specDraftError" />
        <div v-if="specMode === 'single'" class="single-spec-editor">
          <div class="spec-section-title">商品规格</div>
          <div class="single-spec-list">
            <div
              v-for="(item, index) in singleSpecs"
              :key="item.id"
              class="single-spec-row"
              @dragover.prevent
              @drop.prevent="dropSpecValue($event, null, singleSpecs, item.id)"
            >
              <span
                class="spec-value-drag-handle"
                draggable="true"
                title="拖拽调整规格顺序"
                @dragstart.stop="startSpecValueDrag($event, null, item.id)"
                @dragend="draggedSpecValue = null"
              >
                <t-icon name="move" />
              </span>
              <SpecPicture
                :label="item.text" :src="item.photo?.url || ''"
                :upload="(file) => uploadSpecImage(item, 'specText', file)"
                @remove="removeSpecImage(item)"
                @preview="previewSpecImage(item.photo?.url, item.text)"
              />
              <t-input
                v-model="item.text"
                :disabled="isSavedSingleSpec(item)"
                v-bind="
                  fieldFeedback(
                    isDuplicateSingleSpec(item) || specDraftFieldStatus(item.text, item.id),
                    isDuplicateSingleSpec(item) ? '规格名称重复' : '请输入商品规格',
                  )
                "
                placeholder="请输入商品规格"
              />
              <t-button shape="square" variant="text" :theme="buttonTheme('delete')" aria-label="删除规格项" title="删除规格项" :disabled="isSavedSingleSpec(item)" @click="removeSingleSpec(index)">
                <t-icon name="delete" />
              </t-button>
              <t-button
                :class="{ 'spec-add-hidden': index !== singleSpecs.length - 1 }"
                shape="square"
                :theme="buttonTheme('create')"
                variant="outline"
                title="新增规格项"
                aria-label="新增规格项"
                @click="addSingleSpec"
              >
                <t-icon name="add" />
              </t-button>
            </div>
          </div>
        </div>

        <div v-else class="layered-spec-editor">
          <div class="selected-tags">
            <button
              v-for="group in specGroups"
              :key="group.field"
              type="button"
              :draggable="canDragSpecGroup(group)"
              :disabled="isSpecGroupDisabled(group) && !canDragSpecGroup(group)"
              :aria-disabled="isSpecGroupDisabled(group)"
              :title="specStructureLocked ? (group.selected ? '拖拽调整属性顺序' : undefined) : isSpecGroupDisabled(group) ? '最多选择 3 个销售属性' : '拖拽调整属性顺序，点击选择属性'"
              :class="['spec-attr-tag', { active: group.selected, disabled: isSpecGroupDisabled(group) }]"
              @dragstart="startSpecGroupDrag($event, group.field)"
              @dragover.prevent
              @drop.prevent="dropSpecGroup(group.field)"
              @dragend="draggedSpecField = null"
              @click="toggleSpecGroup(group)"
            >
              <t-icon name="move" />
              {{ group.name }}
            </button>
          </div>
          <div v-if="!specGroups.length" class="layered-empty">当前分类暂无已发布的属性模板</div>
          <div v-else-if="!selectedSpecGroups.length" class="layered-empty">请选择销售属性标签</div>
          <div
            v-for="group in selectedSpecGroups"
            :key="group.field"
            class="spec-group"
            @dragover.prevent
            @drop.prevent="dropSpecGroup(group.field)"
          >
            <div
              class="spec-group-head"
              draggable="true"
              title="拖拽调整属性顺序"
              @dragstart="startSpecGroupDrag($event, group.field)"
              @dragend="draggedSpecField = null"
            >
              <div class="spec-group-title">
                <t-icon name="move" />
                <span v-if="salesAttributeByKey(group.field)?.required" style="color: var(--td-error-color)">* </span
                >{{ group.name }}
              </div>
              <t-checkbox
                :key="group.withImage && imageRemovalVisible ? 'confirming' : 'editing'"
                :checked="group.withImage"
                :disabled="!!selectedImageGroup && selectedImageGroup !== group"
                :title="selectedImageGroup && selectedImageGroup !== group ? '请先取消「' + selectedImageGroup.name + '」的添加图片' : '添加图片'"
                @change="requestImageChange(group, !!$event)"
              >添加图片</t-checkbox>
            </div>
            <div class="layered-values" :class="{ 'with-images': group.withImage }">
              <div
                v-for="(value, index) in group.values"
                :key="value.id"
                class="layered-value-row"
                @dragover.prevent
                @drop.prevent="dropSpecValue($event, group.field, group.values, value.id)"
              >
                <span
                  class="spec-value-drag-handle"
                  draggable="true"
                  title="拖拽调整属性值顺序"
                  aria-label="拖拽调整属性值顺序"
                  @dragstart.stop="startSpecValueDrag($event, group.field, value.id)"
                  @dragend.stop="draggedSpecValue = null"
                >
                  <t-icon name="move" />
                </span>
                <SpecPicture
                  v-if="group.withImage"
                  :label="value.value" :src="value.photo?.url || ''"
                  :upload="(file) => uploadSpecImage(value, group.field, file)"
                  @remove="removeSpecImage(value)"
                  @preview="previewSpecImage(value.photo?.url, value.value)"
                />
                <t-select
                  v-if="salesAttributeByKey(group.field)?.type === 'select'"
                  :value="value.value"
                  :disabled="lockedLayeredValueIds.has(value.id)"
                  v-bind="specAttributeFeedback(group, value)"
                  clearable
                  :placeholder="controlPlaceholder(group.name, 'select')"
                  @change="value.value = String($event ?? '')"
                >
                  <t-option
                    v-for="item in salesAttributeByKey(group.field)?.options"
                    :key="item"
                    :label="item"
                    :value="item"
                    :disabled="isSpecOptionSelected(group, value.id, item)"
                  />
                </t-select>
                <component
                  :is="salesAttributeByKey(group.field)?.valueType === 'number' ? DecimalInput : 't-input'"
                  v-else
                  v-model="value.value"
                  :disabled="lockedLayeredValueIds.has(value.id)"
                  :plain="true"
                  large-number
                  v-bind="specAttributeFeedback(group, value)"
                  :placeholder="controlPlaceholder(group.name, 'input')"
                  @blur="!lockedLayeredValueIds.has(value.id) && normalizeSpecAttribute(group, value)"
                />
                <t-button
                  shape="square"
                  variant="text"
                  :theme="buttonTheme('delete')"
                  aria-label="删除属性值"
                  title="删除属性值"
                  @click="removeSpecValue(group.field, value.id)"
                >
                  <t-icon name="delete" />
                </t-button>
                <t-button
                  :theme="buttonTheme('create')"
                  :class="{ 'spec-add-hidden': index !== group.values.length - 1 || !canAddSpecValue(group) }"
                  shape="square"
                  variant="outline"
                  aria-label="新增属性值"
                  title="新增属性值"
                  @click="addSpecValue(group.name)"
                >
                  <t-icon name="add" />
                </t-button>
              </div>
            </div>
          </div>
        </div>

        <div class="spec-dialog-footer">
          <t-button :theme="buttonTheme('reset')" variant="text" @click="resetSpecDialog">重置</t-button>
          <t-button data-form-submit :theme="buttonTheme('create')" @click="confirmCreateSpec">{{
            formConfirmationText(specFormMode)
          }}</t-button>
          <t-button :theme="buttonTheme('cancel')" variant="base" @click="closeSpecDialog">取消</t-button>
        </div>
      </div>
    </AdminDialog>
    <AdminDialog
      v-model:visible="imageRemovalVisible"
      :confirmation="operationConfirmation('移除')"
      confirm-function="remove"
      header="是否移除本层规格图片？"
      cancel-btn="取消"
      @confirm="confirmImageRemoval"
      @cancel="cancelImageRemoval"
      @close="cancelImageRemoval"
    >
      取消「{{ selectedImageGroup?.name }}」的添加图片或改选其他层后，保存规格将清空原层的图片。本次上传的图片也会取消填充。
    </AdminDialog>
    <AdminDialog
      v-model:visible="specModeConfirmVisible"
      :confirmation="operationConfirmation('切换展示模式')"
      confirm-function="edit"
      header="是否切换规格展示模式？"
      cancel-btn="取消"
      @confirm="confirmSpecModeChange"
      @cancel="specModeConfirmVisible = false"
      @close="specModeConfirmVisible = false"
    >
      {{ specModeConfirmMessage }}
    </AdminDialog>
    <t-drawer
      v-model:visible="priceDrawerVisible"
      header="批量填写商品规格信息"
      placement="right"
      size="min(1180px, 100%)"
      lazy
      destroy-on-close
      @close="closePriceDrawer"
    >
      <div ref="priceFormRoot" class="batch-fill-panel batch-fill-panel--source">
        <t-card class="batch-section" title="选择批量范围">
          <template #actions
            ><t-typography-text theme="secondary">未选择属性值时默认填充全部规格</t-typography-text></template
          >
          <div class="batch-filter-list">
            <div v-for="filter in batchFilterOptions" :key="filter.field" class="batch-filter-row">
              <t-typography-text class="batch-filter-label" strong>{{ filter.label }}</t-typography-text>
              <div class="batch-filter-values">
                <t-check-tag
                  :checked="!batchFillFilters[filter.field].length"
                  size="small"
                  :checked-props="{ theme: 'primary', variant: 'light-outline' }"
                  :unchecked-props="{ variant: 'outline' }"
                  @change="clearBatchFilterField(filter.field)"
                >
                  全部
                </t-check-tag>
                <t-check-tag
                  v-for="value in filter.values"
                  :key="value"
                  :checked="isBatchFilterValueSelected(filter.field, value)"
                  size="small"
                  :checked-props="{ theme: 'primary', variant: 'light-outline' }"
                  :unchecked-props="{ variant: 'outline' }"
                  @change="toggleBatchFilterValue(filter.field, value)"
                >
                  {{ value }}
                </t-check-tag>
              </div>
            </div>
          </div>
          <t-typography-text class="batch-match-tip" theme="secondary"
            >当前将批量填充 {{ batchFillMatchedRows.length }} 条规格</t-typography-text
          >
        </t-card>

        <t-card class="batch-section" title="填写字段">
          <template #actions>
            <t-typography-text theme="secondary">留空的字段不会覆盖原规格数据</t-typography-text>
          </template>
          <div class="batch-field-grid">
            <t-form-item label="成本价">
              <SpecPriceInput
                v-model="batchFillForm.cost"
                form-layout
                placeholder="请输入价格"
                label="价格"
                optional
                :submitted="batchFillSubmitted"
                @change="handleBatchCostChange"
              />
            </t-form-item>

            <t-form-item label="数量">
              <DecimalInput
                v-model="batchFillForm.quantity"
                :decimal-places="0"
                :status="
                  batchFillSubmitted && !batchQuantityValid
                    ? 'error'
                    : undefined
                "
                :tips="
                  batchFillSubmitted && !batchQuantityValid
                    ? batchFillForm.quantity === 0 ? '所选规格均允许超卖时，数量才可填 0' : '请输入非负整数'
                    : undefined
                "
                placeholder="请输入数量"
                theme="normal"
                :min="0"
              />
            </t-form-item>
            <t-form-item
              v-for="field in batchEditableSalesFields"
              :key="field.key"
              :label="field.label"
            >
              <t-select
                v-if="field.type === 'select'"
                v-model="batchSalesAttributes[field.key]"
                v-bind="batchAttributeFeedback(field)"
                clearable
                :placeholder="controlPlaceholder(field.label, 'select')"
              >
                <t-option v-for="value in field.options" :key="value" :label="value" :value="value" />
              </t-select>
              <component
                :is="field.valueType === 'number' ? DecimalInput : 't-input'"
                v-else
                v-model="batchSalesAttributes[field.key]"
                :plain="true"
                large-number
                v-bind="batchAttributeFeedback(field)"
                clearable
                :placeholder="controlPlaceholder(field.label, 'input')"
                @blur="normalizeBatchAttribute(field)"
              />
            </t-form-item>
          </div>
        </t-card>
      </div>
      <template #footer>
        <t-space size="small">
          <t-button :theme="buttonTheme('save')" @click="savePriceDrawer">
            <template #icon><t-icon name="save" /></template>
            {{ formConfirmationText('edit') }}
          </t-button>
          <t-button :theme="buttonTheme('cancel')" @click="closePriceDrawer">取消</t-button>
        </t-space>
      </template>
    </t-drawer>
    <t-dialog
      v-model:visible="reasonDialogVisible"
      :header="reasonState.isBatch ? '批量下架商品' : '下架商品'"
      width="520px"
      placement="center"
      :confirm-btn="submitReasonButton"
      :cancel-btn="cancelButtonProps('取消')"
      @confirm="submitReasonOnce"
      @cancel="closeReasonDialog"
      @close="closeReasonDialog"
    >
      <t-form ref="reasonFormRoot" :data="reasonForm" label-width="100px" colon>
        <t-form-item label="下架原因" required-mark>
          <t-select
            v-bind="reasonFeedback.field('reason', reasonForm.reason)"
            v-model="reasonForm.reason"
            placeholder="请选择下架原因"
          >
            <t-option v-for="item in offShelfReasons" :key="item" :label="item" :value="item" />
          </t-select>
        </t-form-item>
        <t-form-item label="详细说明" v-bind="reasonFeedback.field('detail', reasonForm.detail)">
          <t-textarea v-model="reasonForm.detail" :maxlength="100" placeholder="请输入详细说明" :autosize="{}" />
        </t-form-item>
      </t-form>
    </t-dialog>
    <t-drawer
      :visible="detailDialogVisible || detailIndicator"
      header="商品详情"
      :close-btn="true"
      size="min(1240px, 100%)"
      placement="right"
      :footer="false"
      @close="closeDetailDialog"
    >
      <t-loading v-if="detailIndicator" />
      <ProductDetail
        v-else-if="detailProduct"
        :product="detailProduct"
        :attribute-names="detailAttributeNames"
        :operations="false"
        drawer-layout
        @preview="openProductMediaPreview"
      />
    </t-drawer>
    <AdminMediaPreviewDialog
      v-model:visible="imagePreviewVisible"
      :header="imagePreviewTitle"
      :prevent-scroll-through="false"
      @close="closeImagePreview"
    >
      <div class="image-preview-dialog zdm-media-preview__group">
        <video
          v-if="imagePreviewVisible && productPreviewType === 'video'"
          :src="imagePreviewSrc"
          controls
          autoplay
          playsinline
          aria-label="商品视频播放器"
        />
        <img v-else-if="imagePreviewVisible" :src="imagePreviewSrc" :alt="imagePreviewTitle" />
      </div>
    </AdminMediaPreviewDialog>
    <FinishedOperationLogs v-if="canViewOperationLogs" v-model:visible="operationLogsVisible" />
    <AdminConfirmDialog
      v-model:visible="confirmDialogVisible"
      :loading="saving"
      :function="buttonFunctionFor('stock', confirmState.type)"
      :action="redirectSold ? '转入已售完' : confirmAction"
      :title="redirectSold ? '无法放回仓库，是否转入“已售完”？' : undefined"
      object-type="商品"
      :object-name="confirmState.product?.name"
      @confirm="handleConfirm"
      @cancel="closeConfirmDialog"
      @close="closeConfirmDialog"
    >
      {{ confirmState.content }}
    </AdminConfirmDialog>
    <OperationsBatchShelfResult
      v-model:visible="allBatchResultVisible"
      :result="allBatchResult"
      :operation="batchOperation"
      :recycle-restore="recycleRestoreResult"
    />
  </div>
</template>

<script setup lang="ts">
import { pricingColumn } from '@/services/catalogPricing';
import OversellChoice from './OversellChoice.vue';
import SpecPicture from './SpecPicture.vue';
import { useServerFields, useBoundServerFields } from '@/utils/serverFieldValidation';
import { useContentRequest } from '@/composables/useContentRequest';
import { useDialogLoading } from '@/composables/useDialogLoading';
import { usePendingAction } from '@/composables/usePendingAction';
import { useDelayedLoading } from '@/composables/useDelayedLoading';
import { useOperationPreflight, requireCondition } from '@/composables/useOperationPreflight';
import { useListBatchSelection } from '@/components/foundation';
import DecimalInput from '@/components/DecimalInput.vue';
import { deleteProductsBatch } from '@/services/productBatchDelete';
import { canBatchDelete } from '@/services/productBatchPermissions';
import { batchRequestError } from '@/services/productBatchFeedback';
import defaultImage from '@/pages/store-services/default-image.png';
import OperationsBatchShelfResult from '@/components/OperationsBatchShelfResult.vue';
import { recoverSupplyProducts, shelfProductsFromAll } from '@/services/productAllBatchShelf';
import type { BatchShelfResult } from '@/services/operationsBatchShelf';
const batchOperation = ref<'上架' | '删除' | '放回仓库'>('上架');
const recycleRestoreResult = ref(false);
const allBatchResultVisible = ref(false);
const allBatchResult = ref<BatchShelfResult>({ total: 0, successCount: 0, failureCount: 0, failures: [] });
import ProductListIdentity, { productIdentityColumnWidth } from '@/components/ProductListIdentity.vue';
import { initialProductListTab, isAllProductStatus, productCreationColumns } from '@/services/productAllView';
import WarehouseEntryInformation from '@/components/WarehouseEntryInformation.vue';
import { useStateActivitySort } from '@/composables/useStateActivitySort';
import { useSpecTableLayout } from '../shared/useSpecTableLayout';
import { useCommodityModule } from '@/composables/useCommodityModule';
const commodity = useCommodityModule();

import { formConfirmationText } from '@/components/foundation/actions/confirmation';
import { operationConfirmation, dialogButtonProps } from '@/components/foundation/actions/confirmation';
import { buttonTheme, buttonFunctionFor, cancelButtonProps } from '@/components/foundation/actions/buttonFunctions';
import { rejectFormSubmission } from '@/utils/submitValidation';
import { fieldFeedback, requiredFieldFeedback, useFormFeedback } from '@/utils/formValidation';
import {
  templateAttributeError,
  formatTemplateNumber,
  unchangedTemplateValue,
  type TemplateAttributeField,
} from '../shared/finishedStockAttributeValidation';
import AdminListToolbar from '@/components/foundation/AdminListToolbar.vue';
import { controlPlaceholder } from '@/utils/controlPlaceholder';
import { stateActivitySortIcon, stateActivityColumns } from '@/services/productStateActivity';
import { filterFinishedStockItems } from '../shared/finishedStockListFilter';
import { finishedStockFormIssues, isValidSourceSpecCost, isValidSourceSpecQuantity, validBatchQuantity } from '../shared/finishedStockFormValidation';
import { useFinishedStockSpecDialog } from '../shared/useFinishedStockSpecDialog';
import { buildFinishedStockTemplateFields } from '../shared/finishedStockTemplateFields';
import { useFinishedStockPriceEditor } from '../shared/finishedStockPriceEditor';
import { useFinishedStockSpecRows } from '../shared/finishedStockSpecRows';
import {
  dimensionsWithRemovedSpecs,
  historicalSpecPrice,
  mergeRemovedSpecRows,
  removedSpecRowAttributes,
  removedSpecRowClass,
  createSpecEditorCellSpan,
  visibleSalesSpecRows,
  withSpecEditorCellStyles,
} from '../shared/inlineRemovedSpecs';
import '../shared/inline-removed-spec.css';
import { buildFinishedProductPayload } from '../shared/finishedStockPayload';
import type {
  FinishedStockToolbarAction,
  FinishedStockRowAction,
  StockStatus,
  StockTab,
  PublisherType,
  RowAction,
  BatchAction,
  FormSectionKey,
  SpecMode,
  LayeredSpecField,
  BatchFilterField,
  ConfirmType,
  ProductFormMode,
  TabConfig,
  FilterState,
  PaginationState,
  StockItem,
  ProductForm,
  SpecRow,
  BatchFillForm,
  SingleSpecItem,
  SpecValue,
  SpecGroup,
  CategoryCascaderOption,
} from '../shared/finishedStockPageModel';
import { formatProductDateTime as formatDateTime } from '@/utils/formatProductDateTime';
import type { PrimaryTableCol, TableRowData } from 'tdesign-vue-next';
import AdminSideMenu from '@/components/AdminSideMenu.vue';
import AdminTopNav from '@/components/AdminTopNav.vue';
import { supplyProductAvailable, supplyStockActions } from '../shared/finishedStockActions';
import ProductRichEditor from '@/components/ProductRichEditor.vue';
import SpecPriceInput from '../management/components/SpecPriceInput.vue';
import FinishedOperationLogs from '../management/components/FinishedOperationLogs.vue';
import { usePermissionTabs } from '@/composables/usePermissionTabs';
import { hasPermission } from '@/services/adminPermissions';
import { getLoginUser } from '@/services/auth';
import { isValidSpecPriceNumber } from '../management/priceValidation';
import { copySpecDimensions, orderLayeredRows, editableSalesFields } from '../management/layeredSpecs';
import { resetProductForm } from '../management/productFormState';
import {
  adminFeedback,
  AdminConfirmDialog,
  AdminDialog,
  AdminMediaPreviewDialog,
  AdminMediaUpload,
  AdminSectionCard,
  getSafeErrorMessage,
  type AdminMediaValue,
} from '@/components/foundation';
import {
  type FinishedProductPayload,
  type FinishedSpecDimension,
  type FinishedProductRecord,
} from '@/services/finishedProducts';
const {
  createFinishedProduct,
  deleteFinishedProduct,
  clearProductRecycle,
  editFinishedProduct,
  listFinishedProducts,
  listFinishedProductFormOptions,
  releaseTemporaryFinishedProductMedia,
  updateFinishedProduct,
  uploadFinishedProductMedia,
} = commodity.products;
import { type ProductCategoryRecord } from '@/services/productCategories';
import { type FinishedProductTemplateAttribute } from '@/services/finishedProducts';
const { listFinishedProductTemplateAttributes } = commodity.products;
import { type ProductAttributeRecord } from '@/services/productAttributes';
import { type SupplierRecord } from '@/services/suppliers';
import ProductDetail from '../management/components/ProductDetail.vue';
import FinishedRowWarnings from '../management/components/FinishedRowWarnings.vue';
import { AdminListLayout, AdminPagination } from '@/components/foundation';
import { computed, h, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
const tabs: TabConfig[] = [
  { value: 'all', label: '全部' },
  { value: 'warehouse', label: '仓库中' },
  { value: 'selling', label: '已上架' },
  { value: 'soldOut', label: '已售完' },
  { value: 'recycle', label: '回收站' },
];
const pageSizeOptions = [10, 20, 50];
const offShelfReasons = ['库存异常', '价格调整', '图片更新', '供应商申请'];
const productPermissionPrefix = computed(() => `supply-chain.${commodity.moduleKey}`);
const activeTab = ref<StockTab>(initialProductListTab(useRoute().query.tab));
const operations = useOperationPreflight(() => activeTab.value);
const preparation = useContentRequest();
operations.onInvalidate(preparation.cancel);

const { descending, tableSort, toggleTimeSort, onTimeSortChange } = useStateActivitySort(activeTab, () => {
  currentPagination.value.current = 1;
});
const finishedScope: Record<StockTab, string> = {
  all: 'all',
  warehouse: 'warehouse',
  selling: 'selling',
  soldOut: 'sold-out',
  recycle: 'recycle',
};
const hasFinishedAction = (action: string, status = activeTab.value) =>
  hasPermission(
    getLoginUser(),
    ['publish', 'batch-shelf'].includes(action)
      ? `${productPermissionPrefix.value}.${action}`
      : `${productPermissionPrefix.value}.${finishedScope[status]}.${action}`,
  );
const { visibleTabs: finishedTabs, showTabRail: showFinishedTabRail } = usePermissionTabs({
  tabs,
  activeTab,
  canAccess: (tab) =>
    hasFinishedAction('view', tab.value) &&
    (tab.value !== 'all' || hasFinishedAction('view', 'warehouse') || hasFinishedAction('view', 'selling')),
});
const finishedActionCodes: Record<string, string> = {
  publish: 'publish',
  batchDelete: 'delete',
  batchShelf: 'batch-shelf',
  batchOffShelf: 'batch-off-shelf',
  batchRestore: 'batch-restore',
  batchPurge: 'batch-purge',
  clearRecycle: 'clear',
  shelf: 'shelf',
  offShelf: 'off-shelf',
  edit: 'edit',
  delete: 'delete',
  detail: 'detail',
  price: 'price',
  restore: 'restore',
  purge: 'purge',
};
const route = useRoute();
const router = useRouter();
const productFormRoot = ref<HTMLElement>();
const specFormRoot = ref<HTMLElement>();
const priceFormRoot = ref<HTMLElement>();
const reasonFormRoot = ref();
const listRequest = useContentRequest();
const loading = listRequest.pending;
const saving = ref(false);
const selectedKeys = ref<number[]>([]);
const formPageVisible = ref(false);
const formPageMode = ref<ProductFormMode>('create');
const activeFormSection = ref<FormSectionKey>('description');
const formAnchorNav = ref<HTMLElement>();
const formAnchorSlot = ref<HTMLElement>();
const formAnchorHeight = ref(72);
const formAnchorStyle = ref({ left: '0px', width: '0px', top: '64px' });
const updateFormAnchorPosition = () => {
  const slot = formAnchorSlot.value;
  if (!slot) return;
  const rect = slot.getBoundingClientRect();
  const top = Math.max(0, document.querySelector('.top-nav')?.getBoundingClientRect().bottom ?? 0);
  formAnchorStyle.value = { left: `${rect.left}px`, width: `${rect.width}px`, top: `${top}px` };
  formAnchorHeight.value = formAnchorNav.value?.parentElement?.getBoundingClientRect().height ?? 72;
};
watch(
  formAnchorSlot,
  (slot, _previous, onCleanup) => {
    if (!slot) return;
    const observer = new ResizeObserver(updateFormAnchorPosition);
    observer.observe(slot);
    if (formAnchorNav.value?.parentElement) observer.observe(formAnchorNav.value.parentElement);
    window.addEventListener('scroll', updateFormAnchorPosition, { passive: true });
    window.addEventListener('resize', updateFormAnchorPosition);
    updateFormAnchorPosition();
    onCleanup(() => {
      observer.disconnect();
      window.removeEventListener('scroll', updateFormAnchorPosition);
      window.removeEventListener('resize', updateFormAnchorPosition);
    });
  },
  { flush: 'post' },
);
const formSections = computed<{ key: FormSectionKey; label: string }[]>(() => [
  { key: 'description', label: '图文描述' },
  { key: 'base', label: '基础信息' },
  { key: 'sales', label: '销售信息' },
]);
const scrollToFormSection = (key: FormSectionKey) => {
  const section = document.getElementById(`finished-product-${key}`);
  if (!section) return;
  activeFormSection.value = key;
  updateFormAnchorPosition();
  const offset = Number.parseFloat(formAnchorStyle.value.top) + formAnchorHeight.value + 16;
  window.scrollTo({
    top: Math.max(0, window.scrollY + section.getBoundingClientRect().top - offset),
    behavior: 'smooth',
  });
};
const categoryDialogVisible = ref(false);
const categorySwitchWarningVisible = ref(false);
const productMediaUploading = ref(0);
const specDialogVisible = ref(false);
const validatedSpecDraftIds = ref(new Set<number>());
const specDraftFieldStatus = (value: string, id: number) =>
  validatedSpecDraftIds.value.has(id) && !value?.trim() ? 'error' : undefined;
const priceDrawerVisible = ref(false);
const reasonDialogVisible = ref(false);
const reasonFeedback = useFormFeedback(reasonDialogVisible);
const confirmDialogVisible = ref(false);
const detailDialogVisible = ref(false);
const imagePreviewVisible = ref(false);
const detailProduct = ref<StockItem | null>(null);
const editingProduct = ref<StockItem | null>(null);
const lockSavedSpecs = computed(() => editingProduct.value?.firstShelved === true);
const isSavedSpec = (row?: SpecRow) => lockSavedSpecs.value && row?.skuId != null;
const imagePreviewSrc = ref('');
const imagePreviewTitle = ref('商品主图');
const productPreviewType = ref<'image' | 'video'>('image');
const selectedCategoryId = ref<number>();
const selectedCategoryPath = ref('');
const categoryPickerSelection = ref<number[]>([]);
const specMode = ref<SpecMode>('single');
const confirmedSpecMode = ref<SpecMode>('single');
const confirmedLayeredFields = ref<LayeredSpecField[]>([]);
const confirmedSpecDimensions = ref<FinishedSpecDimension[]>([]);
const confirmedImageField = ref<LayeredSpecField | null>(null);
const singleSpecs = ref<SingleSpecItem[]>([{ id: Date.now(), text: '', imageUploaded: false }]);
const specRows = ref<SpecRow[]>([]);
const originalSpecRows = ref<SpecRow[]>([]);
type FirstGroupPeers = { firstGroupIds?: Set<number | string>; firstGroupKey?: string };
const stagedRemovalPeers = ref(new Map<number, { ids: Set<number | string>; leaf?: string; photo?: SpecRow['specPhoto'] } & FirstGroupPeers>());
const deletedSpecDrafts = ref(new Map<number, {
  row: SpecRow;
  dimensionKeys: string[];
  peers: Set<number | string>;
} & FirstGroupPeers>());
const batchFillFilters = reactive<Record<BatchFilterField, string[]>>({
  specText: [],
  material: [],
  length: [],
  color: [],
  size: [],
});
const submitAttempted = ref(false);
const newSpecsAwaitingSubmit = ref(false);
const specSubmitted = computed(() => submitAttempted.value && !newSpecsAwaitingSubmit.value);
const salesSpecificationFeedback = useFormFeedback(formPageVisible);
const requiredFieldStatus = (value: unknown) =>
  submitAttempted.value && !String(value ?? '').trim() ? 'error' : undefined;
const mainImageSlots = ref<(AdminMediaValue | undefined)[]>(Array.from({ length: 5 }));
const mainImages = computed(() => mainImageSlots.value.filter((item): item is AdminMediaValue => Boolean(item)));
const mainImageUploadIndexes = [0, 1, 2, 3, 4];
const mainImageMedia = computed(() => mainImageSlots.value[0]);
const videoMedia = ref<AdminMediaValue>();
const pendingUploadedMediaIds = new Set<number>();
const productCategories = ref<ProductCategoryRecord[]>([]);
const productAttributes = ref<ProductAttributeRecord[]>([]);
const categoryAttributeBindings = ref<FinishedProductTemplateAttribute[]>([]);
const newProductBindings = ref<FinishedProductTemplateAttribute[]>([]);
let capturedTemplateCategory: number | undefined;
let templateCapture = 0;
watch(formPageVisible, (visible) => {
  if (!visible) {
    capturedTemplateCategory = undefined;
    newProductBindings.value = [];
    templateCapture++;
  }
});
let templateRefresh: Promise<void> | undefined;
const refreshCategoryAttributeBindings = () => {
  if (!templateRefresh) {
    templateRefresh = listFinishedProductTemplateAttributes()
      .then((bindings) => {
        categoryAttributeBindings.value = bindings;
      })
      .finally(() => {
        templateRefresh = undefined;
      });
  }
  return templateRefresh;
};
const refreshVisibleProductTemplate = () => {
  if (!formPageVisible.value || document.visibilityState === 'hidden') return;
  const category = selectedCategoryId.value;
  const capture = !editingProduct.value && category != null && capturedTemplateCategory !== category;
  const token = capture ? ++templateCapture : templateCapture;
  void (capture ? refreshCategoryAttributeBindings() : Promise.resolve())
    .then(() => {
      if (
        capture &&
        token === templateCapture &&
        formPageVisible.value &&
        !editingProduct.value &&
        selectedCategoryId.value === category
      ) {
        newProductBindings.value = categoryAttributeBindings.value.filter((binding) => binding.categoryId === category);
        capturedTemplateCategory = category;
      }
    })
    .catch(() => {
      adminFeedback.error('发布配置刷新失败，请重试');
    });
};
watch([formPageVisible, selectedCategoryId], refreshVisibleProductTemplate, { flush: 'post' });
const productSuppliers = ref<SupplierRecord[]>([]);
const dataItems = ref<StockItem[]>([]);
const shelfErrors = reactive<Record<number, string>>({});
const categoryCascaderOptions = computed<CategoryCascaderOption[]>(() => {
  const enabled = productCategories.value.filter(
    (category) => category.scope === commodity.scope && category.status !== 'disabled',
  );
  const childrenByParent = new Map<number | undefined, ProductCategoryRecord[]>();
  enabled.forEach((category) => {
    const parentId = category.parentId ?? undefined;
    const siblings = childrenByParent.get(parentId) ?? [];
    siblings.push(category);
    childrenByParent.set(parentId, siblings);
  });
  const build = (parentId?: number, parentPath = ''): CategoryCascaderOption[] =>
    (childrenByParent.get(parentId) ?? [])
      .sort((first, second) => (first.sortOrder ?? 0) - (second.sortOrder ?? 0) || first.id - second.id)
      .map((category) => {
        const path = parentPath ? `${parentPath} / ${category.name}` : category.name;
        const children = build(category.id, path);
        return { label: category.name, value: path, ...(children.length ? { children } : {}) };
      });
  return build(undefined);
});
const enabledFinishedCategories = computed(() =>
  productCategories.value
    .filter((category) => category.scope === commodity.scope && category.status !== 'disabled')
    .sort((first, second) => (first.sortOrder ?? 0) - (second.sortOrder ?? 0) || first.id - second.id),
);
const categoryChildrenByParent = computed(() => {
  const children = new Map<number | undefined, ProductCategoryRecord[]>();
  enabledFinishedCategories.value.forEach((category) => {
    const parentId = category.parentId ?? undefined;
    const siblings = children.get(parentId) ?? [];
    siblings.push(category);
    children.set(parentId, siblings);
  });
  return children;
});
const categoryPickerColumns = computed(() => {
  const columns: ProductCategoryRecord[][] = [categoryChildrenByParent.value.get(undefined) ?? []];
  for (let level = 1; level < 3; level += 1) {
    const parentId = categoryPickerSelection.value[level - 1];
    columns.push(parentId == null ? [] : (categoryChildrenByParent.value.get(parentId) ?? []));
  }
  for (let level = 3; ; level += 1) {
    const parentId = categoryPickerSelection.value[level - 1];
    if (parentId == null) break;
    const children = categoryChildrenByParent.value.get(parentId) ?? [];
    if (!children.length) break;
    columns.push(children);
  }
  return columns;
});
const categoryPickerPath = computed(() => {
  const categoryById = new Map(enabledFinishedCategories.value.map((category) => [category.id, category]));
  return categoryPickerSelection.value
    .map((categoryId) => categoryById.get(categoryId)?.name)
    .filter(Boolean)
    .join(' > ');
});
const hasCategoryChildren = (categoryId: number) => Boolean(categoryChildrenByParent.value.get(categoryId)?.length);
const categoryPathIds = (categoryId?: number) => {
  if (categoryId == null) return [];
  const categoryById = new Map(enabledFinishedCategories.value.map((category) => [category.id, category]));
  const path: number[] = [];
  let current = categoryById.get(categoryId);
  while (current) {
    path.unshift(current.id);
    current = current.parentId == null ? undefined : categoryById.get(current.parentId);
  }
  return path;
};
const defaultFilter = (): FilterState => ({
  pricingStatus: '', productStatus: '',
  keyword: '',
  category: '',
  supplier: '',
});
const filters = reactive<Record<StockTab, FilterState>>({
  all: defaultFilter(),
  warehouse: defaultFilter(),
  selling: defaultFilter(),
  soldOut: defaultFilter(),
  recycle: defaultFilter(),
});
const appliedFilters = reactive<Record<StockTab, FilterState>>({
  all: defaultFilter(),
  warehouse: defaultFilter(),
  selling: defaultFilter(),
  soldOut: defaultFilter(),
  recycle: defaultFilter(),
});
const paginations = reactive<Record<StockTab, PaginationState>>({
  all: { current: 1, pageSize: 10 },
  warehouse: { current: 1, pageSize: 10 },
  selling: { current: 1, pageSize: 10 },
  soldOut: { current: 1, pageSize: 10 },
  recycle: { current: 1, pageSize: 10 },
});
const createEmptyProductForm = (): ProductForm => ({
  supplier: '',
  name: '',
  brand: '',
  model: '',
  style: '',
  shape: '',
  material: '',
  craftTexture: '',
  layers: '',
  functionText: '',
  waterproof: '',
  loadBearing: '',
  origin: '',
  installDesc: '',
  detail: '',
  totalStock: 0,
  merchantCode: '',
  shelfNow: 'later',
});
const productForm = reactive<ProductForm>(createEmptyProductForm());
const createEmptyBatchFillForm = (): BatchFillForm => ({
  cost: '',
  guideCoefficient: '',
  guide: '',
  quantity: null,
});
const batchFillForm = reactive<BatchFillForm>(createEmptyBatchFillForm());
const batchFillSubmitted = ref(false);
const batchSalesAttributes = ref<Record<string, string>>({});
const templateAttributeFields = computed(() =>
  buildFinishedStockTemplateFields(
    selectedCategoryId.value,
    newProductBindings.value,
    confirmedSpecDimensions.value,
    editingProduct.value,
    productAttributes.value,
  ),
);

const attributePrevious = (field: TemplateAttributeField, row?: SpecRow) => {
  if (!editingProduct.value) return { exists: false, value: undefined };
  if (row) {
    const previous =
      row.skuId == null ? undefined : editingProduct.value.variants.find((variant) => variant.id === row.skuId);
    return { exists: Boolean(previous), value: previous?.salesAttributes?.[field.key] };
  }
  const entry = editingProduct.value.attributes.find((item) => `attribute_${item.attributeId}` === field.key);
  return { exists: true, value: entry?.value };
};
const attributeMessage = (field: TemplateAttributeField, value: unknown, row?: SpecRow) => {
  const previous = attributePrevious(field, row);
  return templateAttributeError(field, value, {
    legacyUnchanged: previous.exists && unchangedTemplateValue(value, previous.value),
  });
};
const attributeFeedback = (field: TemplateAttributeField, value: unknown, submitted: boolean, row?: SpecRow) => {
  const showNumericError = Boolean(row) && field.valueType === 'number' && Boolean(String(value ?? '').trim());
  const message = submitted || showNumericError ? attributeMessage(field, value, row) : '';
  return fieldFeedback(Boolean(message), message);
};
const formatAttributeInput = (field: TemplateAttributeField, value: unknown) =>
  field.valueType === 'number' && String(value ?? '').trim() ? formatTemplateNumber(value) : String(value ?? '');
const normalizeAttribute = (field: TemplateAttributeField, value: unknown, row?: SpecRow) => {
  const previous = attributePrevious(field, row);
  if (previous.exists && unchangedTemplateValue(value, previous.value)) return String(value ?? '');
  return attributeMessage(field, value, row) ? String(value ?? '') : formatAttributeInput(field, value);
};
const batchAttributeFeedback = (field: TemplateAttributeField) => {
  const value = batchSalesAttributes.value[field.key];
  const showNumericError = field.valueType === 'number' && Boolean(String(value ?? '').trim());
  const message =
    batchFillSubmitted.value || showNumericError ? templateAttributeError(field, value, { optional: true }) : '';
  return fieldFeedback(Boolean(message), message);
};
const normalizeBatchAttribute = (field: TemplateAttributeField) => {
  if (!templateAttributeError(field, batchSalesAttributes.value[field.key], { optional: true }))
    batchSalesAttributes.value[field.key] = formatAttributeInput(field, batchSalesAttributes.value[field.key]);
};
const specTypeFeedback = useFormFeedback(specDialogVisible);
const specAttributeMessage = (group: SpecGroup, value: SpecValue) => {
  const field = salesAttributeByKey(group.field);
  if (!field) return '';
  const rejected = specTypeFeedback.field(`${group.field}:${value.id}`, value.value);
  if (rejected.status === 'error') return rejected.tips ?? '';
  const unchanged =
    Boolean(value.value.trim()) &&
    Boolean(
      editingProduct.value?.variants.some((variant) =>
        unchangedTemplateValue(value.value, variant.salesAttributes?.[field.key]),
      ),
    );
  return templateAttributeError({ ...field, required: true }, value.value, { legacyUnchanged: unchanged });
};
const specAttributeFeedback = (group: SpecGroup, value: SpecValue) => {
  const message = validatedSpecDraftIds.value.has(value.id) ? specAttributeMessage(group, value) : '';
  const duplicate = isDuplicateSpecValue(group, value);
  return fieldFeedback(Boolean(message) || duplicate, message || (duplicate ? '属性值重复' : ''));
};
const normalizeSpecAttribute = (group: SpecGroup, value: SpecValue) => {
  const field = salesAttributeByKey(group.field);
  if (!field || specAttributeMessage(group, value)) return;
  if (
    editingProduct.value?.variants.some((variant) =>
      unchangedTemplateValue(value.value, variant.salesAttributes?.[field.key]),
    )
  )
    return;
  value.value = formatAttributeInput(field, value.value);
};
const validateAttributeDrafts = () => {
  specTypeFeedback.clear();
  const groups = specGroups.filter((group) => group.selected);
  if (groups.some((group) => group.values.some((value) => Boolean(specAttributeMessage(group, value))))) return false;
  groups.forEach((group) => group.values.forEach((value) => normalizeSpecAttribute(group, value)));
  return true;
};
const validateAttributeRows = (rows: SpecRow[], fields: LayeredSpecField[]) => {
  let valid = true;
  for (const row of rows.filter((row) => !isSavedSpec(row)))
    for (const key of fields) {
      const field = salesAttributeByKey(key);
      if (!field) continue;
      const group = specGroups.find((item) => item.field === key);
      const draft = group?.values.find((value) => value.id === row._specValueIds?.[key]);
      const previous = attributePrevious(field, row);
      if (
        draft &&
        previous.exists &&
        unchangedTemplateValue(draft.value, previous.value) &&
        previous.value !== undefined
      )
        row[key] = previous.value;
      const message = attributeMessage(field, row[key], row);
      if (message) {
        valid = false;
        group?.values
          .filter((value) => value.value.trim() === String(row[key] ?? '').trim())
          .forEach((value) => specTypeFeedback.reject(`${key}:${value.id}`, value.value, message));
      }
    }
  return valid;
};

const attributeFields = computed(() => templateAttributeFields.value.filter((field) => field.role === 'product'));
const salesAttributeFields = computed(() => templateAttributeFields.value.filter((field) => field.role === 'sales'));
const layeredFieldLabels = computed<Record<string, string>>(() => ({
  ...Object.fromEntries(confirmedSpecDimensions.value.map((dimension) => [dimension.key, dimension.name])),
  ...Object.fromEntries(salesAttributeFields.value.map((field) => [field.key, field.label])),
}));
const skuAttributeFields = computed(() =>
  salesAttributeFields.value.filter((field) => confirmedLayeredFields.value.includes(field.key) || field.skuFlag),
);
const specGroups = reactive<SpecGroup[]>([]);
watch(
  skuAttributeFields,
  (fields) => {
    const existing = new Map(specGroups.map((group) => [group.field, group]));
    specGroups.splice(
      0,
      specGroups.length,
      ...[...fields]
        .sort((a, b) => {
          const order = [...existing.keys()];
          const rank = (key: LayeredSpecField) => (order.includes(key) ? order.indexOf(key) : order.length);
          return rank(a.key) - rank(b.key);
        })
        .map((field) =>
          existing.has(field.key)
            ? { ...existing.get(field.key)!, name: field.label }
            : {
                field: field.key,
                name: field.label,
                selected: false,
                withImage: false,
                values: [{ id: Date.now() + field.attributeId, value: '', imageUploaded: false }],
              },
        ),
    );
    fields.forEach((field) => {
      batchFillFilters[field.key] ??= [];
    });
  },
  { immediate: true },
);
const salesAttributeByKey = (key: LayeredSpecField) => salesAttributeFields.value.find((field) => field.key === key);
const reasonState = reactive<{
  product: StockItem | null;
  isBatch: boolean;
}>({
  product: null,
  isBatch: false,
});
const reasonForm = reactive({
  reason: '',
  detail: '',
});
const confirmState = reactive<{
  type: ConfirmType;
  product: StockItem | null;
  content: string;
}>({
  type: 'shelf',
  product: null,
  content: '',
});
const redirectSold = computed(() =>
  confirmState.type === 'restore' && confirmState.product?.status === 'recycle' &&
  !supplyProductAvailable(confirmState.product),
);
const confirmAction = computed(() => {
  const actionMap: Record<ConfirmType, string> = {
    shelf: '上架',
    delete: '删除',
    restore: '放回',
    purge: '彻底删除',
    batchDelete: '批量删除',
    batchShelf: '批量上架',
    batchRestore: '批量放回到仓库',
    batchPurge: '批量彻底删除',
    clearRecycle: '清空回收站',
  };
  return actionMap[confirmState.type];
});
const isFinishedSupplyType = (type: SupplierRecord['supplyTypes'][number]) =>
  type.status !== 'disabled' &&
  (type.code === commodity.scope || type.name === commodity.shortLabel || type.name === commodity.label);
const supplierOptions = computed(() => {
  return productSuppliers.value
    .filter((supplier) => supplier.status !== 'disabled' && supplier.supplyTypes.some(isFinishedSupplyType))
    .map((supplier) => supplier.name);
});
const countByStatus = computed<Record<StockTab, number>>(() => ({
  all: dataItems.value.filter((item) => isAllProductStatus(item.status) && hasFinishedAction('view', item.status))
    .length,
  warehouse: dataItems.value.filter((item) => item.status === 'warehouse').length,
  selling: dataItems.value.filter((item) => item.status === 'selling').length,
  soldOut: dataItems.value.filter((item) => item.status === 'soldOut').length,
  recycle: dataItems.value.filter((item) => item.status === 'recycle').length,
}));
const normalizeStatus = (status?: string): StockStatus =>
  status === 'selling' || status === 'soldOut' || status === 'recycle' ? status : 'warehouse';
const normalizePublisherType = (value?: string): PublisherType => (value === '接口获取' ? '接口获取' : '平台发布');
const categoryPathById = (categoryId?: number) => {
  if (!categoryId) return '未分类';
  const categoryMap = new Map(productCategories.value.map((category) => [category.id, category]));
  const names: string[] = [];
  let current = categoryMap.get(categoryId);
  while (current) {
    names.unshift(current.name);
    current = current.parentId ? categoryMap.get(current.parentId) : undefined;
  }
  return names.length ? names.join(' / ') : '未分类';
};
const supplierNameById = (supplierId?: number) =>
  productSuppliers.value.find((supplier) => supplier.id === supplierId)?.name ?? (supplierId == null ? '平台自营' : '—');
const supplierIdByName = (name: string) =>
  productSuppliers.value.find((supplier) => supplier.name === name && supplier.status !== 'disabled')?.id ??
  productSuppliers.value.find(
    (supplier) => supplier.supplyTypes.some(isFinishedSupplyType) && supplier.status !== 'disabled',
  )?.id;
const formatPriceRange = (guidePrice?: number) => {
  const value = Number(guidePrice ?? 0);
  return value > 0 ? `￥${value.toFixed(2)}` : '-';
};
const toStockItem = (record: FinishedProductRecord): StockItem => {
  const status = normalizeStatus(record.effectiveStatus ?? record.sourceStatus);
  const publisherType = normalizePublisherType(record.publisherType);
  return {
    pricingStatus: record.pricingStatus,
    pricedCount: record.pricedCount,
    id: record.id,
    firstShelved: record.firstShelved,
    specRevision: record.specRevision,
    operationsSpecRevision: record.operationsSpecRevision,
    specChanges: record.specChanges,
    upstreamStates: record.upstreamStates,
    sourceStatus: record.sourceStatus,
    sourceMessage: record.sourceMessage,
    code: record.sku ?? '',
    stateOperatorName: record.stateOperatorName,
    stateOperatedAt: record.stateOperatedAt,
    warehouseEntryType: record.warehouseEntryType,
    warehouseEntryReason: record.warehouseEntryReason,
    warehouseEntryDetail: record.warehouseEntryDetail,
    createdByName: record.createdByName?.trim() || '-',
    createdAt: record.createdAt,
    image: record.mainImageUrl || '',
    name: record.name,
    templateVersionId: record.templateVersionId,
    templateRevision: record.templateRevision,
    attributeTemplateSnapshot: record.attributeTemplateSnapshot,
    attributeDisplayOrder: record.attributeDisplayOrder,
    categoryId: record.categoryId,
    supplierId: record.supplierId,
    category: categoryPathById(record.categoryId),
    stock: record.totalStock ?? 0,
    supplier: record.supplierName ?? supplierNameById(record.supplierId),
    publisherType,
    isExternalSupplier: Boolean(record.supplierId),
    guidePrice: record.guidePrice,
    guidePrices: record.guidePrices,
    markupPrices: record.markupPrices,
    mainImageMediaId: record.mainImageMediaId,
    mainImageMediaIds: record.mainImageMediaIds,
    mainImageUrls: record.mainImageUrls,
    videoMediaId: record.videoMediaId,
    videoUrl: record.videoUrl,
    detail: record.detail || '',
    attributes: record.attributes ?? [],
    variants: record.variants ?? [],
    specDimensions: record.specDimensions,
    priceRange: formatPriceRange(record.guidePrice),
    status,
  };
};
const toProductPayload = (
  item: StockItem,
  patch: Partial<StockItem> & { offShelfReason?: string; offShelfDetail?: string } = {},
): FinishedProductPayload => {
  const nextItem = { ...item, ...patch };
  return {
    expectedSpecRevision: nextItem.specRevision,
    templateVersionId: nextItem.templateVersionId,
    templateRevision: nextItem.templateRevision,
    categoryId: nextItem.categoryId,
    supplierId: nextItem.supplierId,
    name: nextItem.name,
    sku: nextItem.code,
    mainImageMediaId: nextItem.mainImageMediaId!,
    mainImageMediaIds: nextItem.mainImageMediaIds,
    videoMediaId: nextItem.videoMediaId!,
    detail: nextItem.detail,
    totalStock: nextItem.stock,
    guidePrice: nextItem.guidePrice,
    guidePrices: nextItem.guidePrices,
    markupPrices: nextItem.markupPrices,
    attributes: nextItem.attributes,
    variants: nextItem.variants,
    specDimensions: nextItem.specDimensions,
    offShelfReason: patch.offShelfReason,
    offShelfDetail: patch.offShelfDetail,
    operation: nextItem.operation,
    status: nextItem.status,
  };
};
const loadInventoryData = async () => {
  if (!finishedTabs.value.length) return;
  const request = listRequest.start();
  try {
    const [options, products, bindings] = await Promise.all([
      listFinishedProductFormOptions(),
      listFinishedProducts(),
      listFinishedProductTemplateAttributes(),
    ]);
    if (!request.current()) return;
    productCategories.value = options.categories;
    productAttributes.value = options.attributes;
    categoryAttributeBindings.value = bindings;
    productSuppliers.value = options.suppliers;
    dataItems.value = products.map(toStockItem);
    selectedKeys.value = [];
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(error instanceof Error ? error.message : `${commodity.shortLabel}库存加载失败`);
  } finally {
    request.finish();
  }
};
const categoryFilterVisible = ref(false);
const currentFilter = computed(() => filters[activeTab.value]);
const handleCategoryFilterChange = (value: unknown) => {
  if (typeof value !== 'string' || !value) return;
  currentFilter.value.category = value;
  categoryFilterVisible.value = false;
};
const currentAppliedFilter = computed(() => appliedFilters[activeTab.value]);
const currentPagination = computed(() => paginations[activeTab.value]);
watch(activeTab, (tab) => {
  paginations[tab].current = 1;
});
const selectedKeySet = computed(() => new Set(selectedKeys.value));
const formPageTitle = computed(() => (formPageMode.value === 'create' ? '发布商品' : '编辑商品'));
const canSetShelfStatus = computed(() => hasFinishedAction('shelf', 'warehouse'));
const totalStock = computed(() => specRows.value.reduce((sum, row) => sum + Number(row.quantity || 0), 0));
const detailMediaUploading = ref(false);
const productListPath = computed(() => `/supply-chain/${commodity.moduleKey}`);
const handleMenuReselect = (event: Event) => {
  const detail = (
    event as CustomEvent<{
      path?: string;
    }>
  ).detail;
  if (detail?.path === productListPath.value) {
    closeFormPage();
  }
};
onMounted(() => {
  window.addEventListener('admin-menu-reselect', handleMenuReselect);
  window.addEventListener('focus', refreshVisibleProductTemplate);
  document.addEventListener('visibilitychange', refreshVisibleProductTemplate);
  loadInventoryData();
});
onBeforeUnmount(() => {
  window.removeEventListener('admin-menu-reselect', handleMenuReselect);
  window.removeEventListener('focus', refreshVisibleProductTemplate);
  document.removeEventListener('visibilitychange', refreshVisibleProductTemplate);
});
const filteredData = computed(() =>
  filterFinishedStockItems(
    activeTab.value === 'all'
      ? dataItems.value.filter((row) => hasFinishedAction('view', row.status))
      : dataItems.value,
    activeTab.value,
    currentAppliedFilter.value,
    descending.value,
  ).filter(row => !currentAppliedFilter.value.pricingStatus || row.pricingStatus === currentAppliedFilter.value.pricingStatus),
);
const paginationTotal = computed(() => filteredData.value.length);
const pageData = computed(() => {
  const start = (currentPagination.value.current - 1) * currentPagination.value.pageSize;
  return filteredData.value.slice(start, start + currentPagination.value.pageSize);
});
watch(paginationTotal, (total) => {
  if (activeTab.value === 'all')
    currentPagination.value.current = Math.min(
      currentPagination.value.current,
      Math.max(1, Math.ceil(total / currentPagination.value.pageSize)),
    );
});
const pageAllSelected = computed(
  () => pageData.value.length > 0 && pageData.value.every((item) => selectedKeySet.value.has(item.id)),
);
const pagePartiallySelected = computed(
  () => pageData.value.some((item) => selectedKeySet.value.has(item.id)) && !pageAllSelected.value,
);
const baseBatchButtons = computed(() => {
  if (activeTab.value === 'all')
    return [
      ...(hasFinishedAction('publish') ? [{ action: 'publish' as const, label: '发布商品', icon: 'add' }] : []),
      ...(hasFinishedAction('batch-shelf')
        ? [{ action: 'batchShelf' as const, label: '批量上架', icon: 'upload' }]
        : []),
    ];
  const map: Record<
    StockStatus,
    {
      action: BatchAction;
      label: string;

      icon: string;
      className?: string;
    }[]
  > = {
    warehouse: [
      { action: 'publish', label: '发布商品', icon: 'add' },
      { action: 'batchShelf', label: '批量上架', icon: 'upload' },
    ],
    selling: [
      { action: 'publish', label: '发布商品', icon: 'add' },
      { action: 'batchOffShelf', label: '批量下架', icon: 'download', className: 'brown-button' },
    ],
    soldOut: [
      { action: 'batchRestore', label: '批量放回仓库', icon: 'rollback' },
      { action: 'batchShelf', label: '批量上架', icon: 'upload' },
    ],
    recycle: [
      { action: 'batchRestore', label: '批量放回仓库', icon: 'rollback' },
      { action: 'batchPurge', label: '批量彻底删除', icon: 'delete', className: 'deep-danger-button' },
      { action: 'clearRecycle', label: '清空回收站', icon: 'clear' },
    ],
  };
  return map[activeTab.value].filter((button) =>
    activeTab.value === 'soldOut'
      ? hasFinishedAction(button.action === 'batchShelf' ? 'shelf' : 'restore', 'soldOut')
      : hasFinishedAction(finishedActionCodes[button.action]),
  );
});
const batchButtons = computed(() =>
  [
    ...baseBatchButtons.value,
    ...(canBatchDelete(activeTab.value, (state, action) => hasFinishedAction(action, state))
      ? [{ action: 'batchDelete' as const, label: '批量删除', icon: 'delete' }]
      : []),
  ].map((button) => ({
    ...button,
    batch: ['batchDelete', 'batchShelf', 'batchOffShelf', 'batchRestore', 'batchPurge'].includes(button.action),
  })),
);
const { hasBatchActions, selectionColumns } = useListBatchSelection(batchButtons, selectedKeys, activeTab);
const managementToolbarActions = computed<FinishedStockToolbarAction[]>(() =>
  batchButtons.value.map((button) => ({
    id: button.action,
    label: button.label,

    icon: button.icon,
    className: button.className,
    disabled: !['publish', 'clearRecycle'].includes(button.action) && !selectedKeys.value.length,
  })),
);
// Fixed pixel widths; update only when the tab action buttons change.
const operationWidths = {
  all: 208,
  warehouse: 190,
  selling: 208,
  soldOut: 188,
  recycle: 208,
};
const columns = computed<PrimaryTableCol<TableRowData>[]>(() => {
  const base: PrimaryTableCol<TableRowData>[] = [
    { colKey: 'image', title: '商品主图', width: 96 },
    { colKey: 'product', title: '商品名称/ID', width: productIdentityColumnWidth, minWidth: productIdentityColumnWidth },
    { colKey: 'supplier', title: '供应商', width: 180 },
    pricingColumn,
    ...(activeTab.value === 'all'
      ? productCreationColumns(toggleTimeSort)
      : stateActivityColumns(activeTab.value, toggleTimeSort)),
  ];
  if (hasBatchActions.value) {
    base.unshift({ colKey: 'select', title: 'selectTitle', width: 52, align: 'center' });
  }
  if (activeTab.value === 'warehouse' || activeTab.value === 'all') {
    base.splice(base.findIndex((column) => column.colKey === 'supplier') + 1, 0, {
      colKey: 'warehouseEntry',
      title: '入库类型 / 详细说明',
      minWidth: 240,
    });
  }
  base.push({
    colKey: 'operation',
    title: '操作',
    width: operationWidths[activeTab.value],
    align: 'left',
    fixed: 'right',
  });
  return selectionColumns(base, 'select');
});
const requiredColumnTitle = (label: string) => () =>
  h('span', [h('span', { class: 'spec-required-star', style: { color: 'var(--td-error-color)' } }, '*'), label]);
const baseSpecColumns = computed<PrimaryTableCol<TableRowData>[]>(() => {
  const priceColumnsBase: PrimaryTableCol<TableRowData>[] = [
    { colKey: 'cost', title: requiredColumnTitle('成本价'), minWidth: 80 },
    { colKey: 'quantity', title: requiredColumnTitle('数量'), minWidth: 80 },
    { colKey: 'allowOversell', title: '允许超卖' },
  ];
  const tailColumns: PrimaryTableCol<TableRowData>[] = [
    { colKey: 'operation', title: '操作', align: 'left', fixed: 'right' },
  ];
  const createSalesColumn = (field: (typeof salesAttributeFields.value)[number]): PrimaryTableCol<TableRowData> => ({
    colKey: field.key,
    title: field.required ? requiredColumnTitle(field.label) : field.label,
  });
  const orderedSpecColumns: PrimaryTableCol<TableRowData>[] = displayLayeredFields.value.length
    ? displayLayeredFields.value.map((key) => {
        const field = salesAttributeByKey(key);
        const title = field?.label ?? displaySpecDimensions.value.find((dimension) => dimension.key === key)?.name
          ?? layeredFieldLabels.value[key] ?? key;
        return { colKey: key, title };
      })
    : [{ colKey: 'specText', title: '商品规格', minWidth: 100 }];
  const remainingSalesColumns = [
    ...salesAttributeFields.value.filter((field) => !displayLayeredFields.value.includes(field.key)).map(createSalesColumn),
    ...archivedSalesFields.value.filter((field) => !displayLayeredFields.value.some((key) => key === field.key))
      .map(({ key, label }) => ({ colKey: key, title: label })),
  ];
  return [
    ...orderedSpecColumns,
    ...priceColumnsBase,
    ...remainingSalesColumns,
    ...tailColumns,
  ];
});
const hasReactivatedSpecs = computed(() => specRows.value.some((row) => row.reactivatedFromSkuId != null));
const specRowspanAndColspan = computed(() => createSpecEditorCellSpan(salesSpecRows.value, displayLayeredFields.value, confirmedImageField.value));
const layeredSpecErrors = computed(() => {
  const errors = new Map<number, Record<string, string>>();
  if (!specSubmitted.value) return errors;
  const fields = salesAttributeFields.value.filter(({ key }) => displayLayeredFields.value.includes(key));
  const activeIds = new Set(specRows.value.map(({ id }) => id));
  const rows = salesSpecRows.value;
  rows.forEach((row, rowIndex) => {
    const rowErrors: Record<string, string> = {};
    for (const field of fields) {
      const { rowspan = 1 } = specRowspanAndColspan.value({ rowIndex, col: { colKey: field.key } }) ?? {};
      // A merged cell must show the error even if it comes from a row below the visible cell.
      for (const member of rows.slice(rowIndex, rowIndex + rowspan)) {
        if (!activeIds.has(member.id)) continue;
        const message = attributeMessage(field, member[field.key], member);
        if (message) {
          rowErrors[field.key] = message;
          break;
        }
      }
    }
    errors.set(row.id, rowErrors);
  });
  return errors;
});
const layeredSpecError = (rowId: number, field: string) => layeredSpecErrors.value.get(rowId)?.[field] ?? '';
const styledSpecColumns = computed(() =>
  withSpecEditorCellStyles(baseSpecColumns.value, salesSpecRows.value, specRowspanAndColspan.value),
);
const specEditorWidths = computed(() => {
  const widths = new Map<string, number>();
  if (!editingProduct.value) return widths;
  if (hasReactivatedSpecs.value) widths.set('specText', 192);
  widths.set('cost', 120);
  widths.set('quantity', 120);
  for (const field of salesAttributeFields.value) {
    if (!displayLayeredFields.value.includes(field.key)) widths.set(field.key, field.type === 'select' ? 160 : 144);
  }
  return widths;
});
const {
  tableElement: specTableElement,
  contentWidth: specTableContentWidth,
  columns: specColumns,
  fixedLayout: specFixedLayout,
} = useSpecTableLayout(styledSpecColumns, specEditorWidths, computed(() => stagedRemovalPeers.value.size > 0), confirmedImageField);
const batchFilterFields = computed<BatchFilterField[]>(() =>
  confirmedSpecMode.value === 'single' ? ['specText'] : confirmedLayeredFields.value,
);
const batchFilterOptions = computed(() =>
  batchFilterFields.value.map((field) => ({
    field,
    label: field === 'specText' ? '商品规格' : layeredFieldLabels.value[field],
    values: Array.from(new Set(specRows.value.map((row) => String(row[field] || '')).filter(Boolean))),
  })),
);
const isBatchFilterValueSelected = (field: BatchFilterField, value: string) =>
  (batchFillFilters[field] ?? []).includes(value);
const batchFillMatchedRows = computed(() =>
  specRows.value.filter((row) =>
    batchFilterFields.value.every((field) => {
      const selectedValues = batchFillFilters[field] ?? [];
      return selectedValues.length === 0 || selectedValues.includes(String(row[field] || ''));
    }),
  ),
);
const batchEditableSalesFields = computed(() => {
  const layeredFields = confirmedSpecMode.value === 'layered' ? confirmedLayeredFields.value : [];
  return editableSalesFields(salesAttributeFields.value, layeredFields);
});
const tabLabel = (tab: TabConfig) => {
  const count = countByStatus.value[tab.value];
  return `${tab.label}（${count}）`;
};
const rowActions = (row: StockItem) =>
  supplyStockActions(row.status, supplyProductAvailable(row)).filter((action) =>
    hasFinishedAction(action.permission, row.status),
  );
const managementRowButtons = (row: StockItem): FinishedStockRowAction[] =>
  rowActions(row).map((action) => ({ id: action.id, label: action.label }));
const handleManagementRowButton = (action: string, row: StockItem) => {
  handleRowAction(action as RowAction, row);
};
const handleTabChange = () => {
  selectedKeys.value = [];
};
const updateManagementListFilter = (field: 'keyword' | 'supplier', value: string) => {
  currentFilter.value[field] = value;
};
const handleSearch = () => {
  Object.assign(currentAppliedFilter.value, currentFilter.value);
  currentPagination.value.current = 1;
};
const handleReset = () => {
  Object.assign(filters[activeTab.value], defaultFilter());
  handleSearch();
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
    selectedKeys.value = Array.from(
      new Set([...selectedKeys.value, ...pageData.value.map((item) => item.id)]),
    );
  } else {
    const currentIds = new Set(pageData.value.map((item) => item.id));
    selectedKeys.value = selectedKeys.value.filter((id) => !currentIds.has(id));
  }
};
const handleBatchAction = (action: BatchAction) => {
  if (action === 'publish') {
    openCategoryDialog();
    return;
  }
  if (action !== 'clearRecycle' && selectedKeys.value.length === 0) {
    adminFeedback.warning('请先选择商品');
    return;
  }
  if (activeTab.value === 'soldOut' && (action === 'batchRestore' || action === 'batchShelf')) {
    const count = selectedKeys.value.length;
    const question = action === 'batchRestore' ? `是否将选中的 ${count} 件商品放回仓库？` : `是否上架选中的 ${count} 件商品？`;
    openConfirm(action, null, question + '未通过校验的商品仍留在“已售完”，其他商品正常处理。');
    return;
  }
  if (action === 'batchDelete') {
    openConfirm('batchDelete', null, `是否批量删除所选${commodity.label}？删除成功的商品将进入回收站。`);
    return;
  }
  if (action === 'batchShelf') {
    openConfirm('batchShelf', null, `是否批量上架所选${commodity.label}？`);
    return;
  }
  if (action === 'batchOffShelf') {
    openReasonDialog('offShelf', null, true);
    return;
  }
  if (action === 'batchRestore') {
    openConfirm('batchRestore', null,
      `是否将选中的 ${selectedKeys.value.length} 件商品放回仓库？所有规格库存均为 0 且均不允许超卖的商品将转入“已售完”。`,
    );
    return;
  }
  if (action === 'batchPurge') {
    openConfirm('batchPurge', null, `是否批量彻底删除所选${commodity.label}？`);
    return;
  }
  openConfirm('clearRecycle', null, '是否清空回收站？');
};
const handleRowAction = async (action: RowAction, row: StockItem) => {
  operations.select(`${action}:${row.id}`);
  if (action === 'detail') {
    if (row.status === 'recycle') void openRecycleDetail(row);
    return;
  }
  if (action === 'edit') {
    void openProductEditor(row);
    return;
  }
  if (action === 'shelf') {
    await operations.check(`shelf:${row.id}`, () => commodity.products.checkSourceProductShelf(row.id).then(requireCondition), () => {
      openConfirm('shelf', row, `是否上架商品“${row.name}”？`);
    });
    return;
  }
  if (action === 'offShelf') {
    openReasonDialog('offShelf', row, false);
    return;
  }
  if (action === 'restore') {
    openConfirm('restore', row, row.status === 'recycle' && !supplyProductAvailable(row)
      ? `“${row.name}”的所有规格库存均为 0，且均不允许超卖。确认后，商品将移出回收站，转入“已售完”。`
      : `是否将商品“${row.name}”放回仓库？`);
    return;
  }
  if (action === 'delete') {
    openConfirm('delete', row, `是否删除商品“${row.name}”？`);
    return;
  }
  openConfirm('purge', row, `是否彻底删除商品“${row.name}”？`);
};
const hasProductFormContent = () => {
  const defaults = createEmptyProductForm();
  return (
    Object.entries(productForm).some(
      ([key, value]) => String(value ?? '').trim() !== String(defaults[key] ?? '').trim(),
    ) ||
    mainImages.value.length > 0 ||
    Boolean(videoMedia.value) ||
    specRows.value.length > 0 ||
    singleSpecs.value.some((item) => item.text.trim() || item.imageUploaded) ||
    specGroups.some((group) => group.selected || group.values.some((item) => (item.value ?? '').trim()))
  );
};
const showCategoryPicker = () => {
  categoryPickerSelection.value = categoryPathIds(selectedCategoryId.value);
  categoryDialogVisible.value = true;
};
const confirmCategorySwitchWarning = () => {
  categorySwitchWarningVisible.value = false;
  showCategoryPicker();
};
const openCategoryDialog = () => {
  if (formPageVisible.value && formPageMode.value === 'edit') return;
  if (productMediaUploading.value || detailMediaUploading.value) {
    adminFeedback.warning('请等待媒体上传完成后切换分类');
    return;
  }
  if (formPageVisible.value && hasProductFormContent()) {
    categorySwitchWarningVisible.value = true;
    return;
  }
  if (!formPageVisible.value) {
    selectedCategoryId.value = undefined;
    selectedCategoryPath.value = '';
  }
  showCategoryPicker();
};
const closeCategoryDialog = () => {
  categoryDialogVisible.value = false;
};
const selectCategory = (columnIndex: number, categoryId: number) => {
  categoryPickerSelection.value = [...categoryPickerSelection.value.slice(0, columnIndex), categoryId];
};
const confirmCategory = () => {
  if (formPageVisible.value && formPageMode.value === 'edit') return;
  const categoryId = categoryPickerSelection.value.at(-1);
  if (categoryId == null) {
    adminFeedback.warning(`请选择${commodity.label}分类`);
    return;
  }
  if (hasCategoryChildren(categoryId)) {
    adminFeedback.warning('请继续选择下级分类');
    return;
  }
  if (formPageVisible.value && categoryId !== selectedCategoryId.value) {
    const editingTarget = editingProduct.value;
    const pendingIds = [...pendingUploadedMediaIds];
    pendingUploadedMediaIds.clear();
    openFormPage(formPageMode.value);
    editingProduct.value = editingTarget;
    clearSpecDraft();
    Object.assign(batchFillForm, createEmptyBatchFillForm());
    pendingIds.forEach((mediaId) => void releaseTemporaryFinishedProductMedia(mediaId).catch(() => undefined));
  }
  selectedCategoryId.value = categoryId;
  selectedCategoryPath.value = categoryPickerPath.value;
  closeCategoryDialog();
  if (!formPageVisible.value) openFormPage('create');
};
const createDraftId = () => Date.now() + Math.floor(Math.random() * 100000);
const createSingleSpecItem = (text = '', imageUploaded = false): SingleSpecItem => ({
  id: createDraftId(),
  text,
  imageUploaded,
});
const createSpecValue = (value = '', imageUploaded = false): SpecValue => ({
  id: createDraftId(),
  value,
  imageUploaded,
});
const { createBaseSpecRow, createEditSpecRows, createHistoricalSpecRow } = useFinishedStockSpecRows(
  createDraftId,
  () => confirmedSpecMode.value,
  () => undefined,
  () => [],
);
const archivedSpecs = computed(() => editingProduct.value?.specChanges?.filter((task) => task.state === 'removed') ?? []);
const activeSpecDimensions = computed(() => {
  if (!hasReactivatedSpecs.value) return confirmedSpecDimensions.value;
  return confirmedSpecDimensions.value.map((dimension) => {
    const values = specRows.value.map((row) => String(row[dimension.key] ?? '').trim()).filter(Boolean);
    return { ...dimension, values: [...new Set([...dimension.values, ...values])] };
  });
});
const displaySpecDimensions = computed(() => dimensionsWithRemovedSpecs(confirmedSpecDimensions.value, archivedSpecs.value));
const displayLayeredFields = computed<LayeredSpecField[]>(() => {
  if (confirmedSpecMode.value === 'layered') return confirmedLayeredFields.value;
  return specRows.value.length ? [] : displaySpecDimensions.value.map((dimension) => dimension.key as LayeredSpecField);
});
const archivedSalesFields = computed(() => {
  const fields = new Map<string, string>();
  for (const { snapshot } of archivedSpecs.value) {
    for (const [key, label] of Object.entries(snapshot?.attributeNames ?? {})) {
      if (!salesAttributeFields.value.some((field) => field.key === key)) fields.set(key, label);
    }
  }
  return Array.from(fields, ([key, label]) => ({ key, label }));
});
const sourceSkuOrder = (row: SpecRow) => row.skuId ?? row.reactivatedFromSkuId;
const sourceRowIdentity = (row: SpecRow) => sourceSkuOrder(row) ?? `draft:${row.id}`;
const salesSpecRows = computed(() => {
  const active = specRows.value;
  const activeSkuIds = new Set(active.map((row) => row.skuId));
  const staged = originalSpecRows.value.flatMap((row): SpecRow[] =>
    row.skuId != null && stagedRemovalPeers.value.has(row.skuId) && !activeSkuIds.has(row.skuId)
      ? [{
          ...row,
          specPhoto: stagedRemovalPeers.value.get(row.skuId)?.photo,
          removedSpec: { skuId: row.skuId, state: 'removed', handled: true },
        }]
      : [],
  );
  const restoredIds = new Set(active.map((row) => row.reactivatedFromSkuId));
  const historical = [
    ...archivedSpecs.value.map(createHistoricalSpecRow),
    ...staged,
    ...[...deletedSpecDrafts.value.values()].map((draft) => draft.row),
  ].filter((row) => row.skuId == null || !restoredIds.has(row.skuId));
  if (!historical.length && !hasReactivatedSpecs.value) return active;
  const rows = mergeRemovedSpecRows(active, historical, sourceSkuOrder);
  const leaf = displayLayeredFields.value.at(-1);
  const visible = visibleSalesSpecRows(rows, (row) => {
    const draft = deletedSpecDrafts.value.get(row.id);
    const staged = row.skuId == null ? undefined : stagedRemovalPeers.value.get(row.skuId);
    const peers = draft?.peers ?? staged?.ids;
    const originalLeaf = row.removedSpec?.snapshot?.dimensions?.at(-1)?.key ?? draft?.dimensionKeys.at(-1) ?? staged?.leaf;
    const firstGroup = draft ?? staged;
    const originalFirst = row.removedSpec?.snapshot?.dimensions?.[0]?.key ?? firstGroup?.firstGroupKey;
    const firstGroupIds = firstGroup?.firstGroupIds;
    return {
      skuId: sourceRowIdentity(row),
      removed: row.removedSpec?.handled,
      dimensions: displayLayeredFields.value.map((key) => row[key]),
      groupIds: displayLayeredFields.value.map((key) => row.specGroupIds?.[key]),
      peerSkuIds: row.removedSpec?.snapshot?.peerSkuIds ?? (peers && [...peers]),
      removalLeafIndex: displayLayeredFields.value.findIndex((key) => key === originalLeaf),
      firstGroupSkuIds: row.removedSpec?.snapshot?.firstGroupSkuIds ?? (firstGroupIds && [...firstGroupIds]),
      removalFirstGroupIndex: displayLayeredFields.value.findIndex((key) => key === originalFirst),
    };
  });
  return leaf ? orderLayeredRows(visible, displaySpecDimensions.value) : visible;
});
const openFormPage = (mode: ProductFormMode, row?: StockItem) => {
  formPageMode.value = mode;
  formPageVisible.value = true;
  editingProduct.value = row || null;
  if (route.query.form !== mode) {
    router.replace({ path: productListPath.value, query: { form: mode } });
  }
  activeFormSection.value = 'description';
  submitAttempted.value = false;
  newSpecsAwaitingSubmit.value = false;
  resetProductForm(productForm, createEmptyProductForm());
  specRows.value = [];
  originalSpecRows.value = [];
  stagedRemovalPeers.value.clear();
  deletedSpecDrafts.value.clear();
  confirmedSpecMode.value = 'single';
  confirmedLayeredFields.value = [];
  confirmedSpecDimensions.value = [];
  confirmedImageField.value = null;
  mainImageSlots.value = Array.from({ length: 5 });
  videoMedia.value = undefined;
  if (row) {
    productForm.name = row.name;
    productForm.merchantCode = row.code;
    productForm.totalStock = row.stock;
    productForm.supplier = row.supplier;
    productForm.detail = row.detail;
    row.attributes.forEach((attribute) => {
      productForm[`attribute_${attribute.attributeId}`] = attribute.value;
    });
    selectedCategoryId.value = row.categoryId;
    selectedCategoryPath.value = row.category.replaceAll('/', ' > ');
    specRows.value = createEditSpecRows(row);
    confirmedSpecMode.value = row.variants[0]?.displayMode ?? 'single';
    confirmedSpecDimensions.value = copySpecDimensions(row.specDimensions);
    if (confirmedSpecMode.value === 'layered') {
      specRows.value = orderLayeredRows(specRows.value, confirmedSpecDimensions.value);
    }
    confirmedLayeredFields.value = (
      row.specDimensions?.length
        ? row.specDimensions.map((dimension) => dimension.key)
        : skuAttributeFields.value
            .map((field) => field.key)
            .filter((field) => row.variants.some((variant) => variant.salesAttributes?.[field]))
    ) as LayeredSpecField[];
    if (confirmedSpecMode.value === 'layered' && !row.specDimensions?.length) {
      adminFeedback.warning('此商品缺少历史规格顺序，请在编辑规格中核对后保存');
    }
    // Older products only recorded the photo. Keep its layer enabled even after the last photo is cleared.
    const imageDimension = confirmedSpecDimensions.value.find(item => item.withImage)
      ?? confirmedSpecDimensions.value.find(item => specRows.value.some(spec => spec.specPhoto?.field === item.key));
    if (imageDimension) imageDimension.withImage = true;
    confirmedImageField.value = confirmedLayeredFields.value.find(key => key === imageDimension?.key)
      ?? confirmedLayeredFields.value.find(key => specRows.value.some(spec => spec.specPhoto?.field === key)) ?? null;
    originalSpecRows.value = specRows.value.map((spec) => ({ ...spec }));
    const imageIds = row.mainImageMediaIds ?? (row.mainImageMediaId ? [row.mainImageMediaId] : []);
    mainImageSlots.value = Array.from({ length: 5 }, (_, index) =>
      imageIds[index]
        ? {
            name: `${row.name}-主图${index + 1}`,
            mediaId: imageIds[index],
            url: row.mainImageUrls?.[index] ?? row.image,
          }
        : undefined,
    );
    videoMedia.value = row.videoMediaId
      ? { name: `${row.name}-视频`, mediaId: row.videoMediaId, url: row.videoUrl }
      : undefined;
  }
};
const closeFormPage = () => {
  if (pendingUploadedMediaIds.size) {
    const pendingIds = [...pendingUploadedMediaIds];
    pendingUploadedMediaIds.clear();
    pendingIds.forEach((mediaId) => void releaseTemporaryFinishedProductMedia(mediaId));
  }
  formPageVisible.value = false;
  editingProduct.value = null;
  if (route.path === productListPath.value && Object.keys(route.query).length) {
    router.replace({ path: productListPath.value });
  }
};
const uploadProductMedia = async (file: File, expectedType: 'image' | 'video'): Promise<AdminMediaValue> => {
  productMediaUploading.value += 1;
  try {
    const uploaded = await uploadFinishedProductMedia(file);
    if (uploaded.mediaType !== expectedType) {
      await releaseTemporaryFinishedProductMedia(uploaded.id);
      throw new Error(expectedType === 'image' ? '请选择图片文件' : '请选择视频文件');
    }
    pendingUploadedMediaIds.add(uploaded.id);
    return { name: file.name, mediaId: uploaded.id, url: uploaded.url };
  } finally {
    productMediaUploading.value -= 1;
  }
};
const releasePendingProductMedia = (media: Pick<AdminMediaValue, 'mediaId'>) => {
  const mediaId = media.mediaId;
  if (!mediaId || !pendingUploadedMediaIds.has(mediaId)) return;
  pendingUploadedMediaIds.delete(mediaId);
  void releaseTemporaryFinishedProductMedia(mediaId).catch(() => undefined);
};
const {
  decimalNumber,
  handleSpecCostChange,
  handleBatchCostChange,
} = useFinishedStockPriceEditor(() => [], batchFillForm, ref({}));
const {
  specFormMode,
  specModeChanged,
  openSpecDialog: openSpecDraft,
  closeSpecDialog,
  specDraftError,
  specModeConfirmVisible,
  specModeConfirmMessage,
  requestSpecModeChange,
  confirmSpecModeChange,
  clearSpecDraft,
  draggedSpecValue,
  startSpecValueDrag,
  dropSpecValue,
  draggedSpecField,
  startSpecGroupDrag,
  dropSpecGroup,
  selectedImageGroup,
  requestImageChange,
  imageRemovalVisible,
  confirmImageRemoval,
  cancelImageRemoval,
  selectedSpecGroups,
  addSingleSpec,
  removeSingleSpec,
  isSavedSingleSpec,
  isDuplicateSingleSpec,
  isDuplicateSpecValue,
  isSpecOptionSelected,
  canAddSpecValue,
  addSpecValue,
  removeSpecValue,
  isSpecGroupDisabled,
  canDragSpecGroup,
  toggleSpecGroup,
  resetSpecDialog,
  specStructureLocked,
  lockedLayeredValueIds,
  confirmCreateSpec: confirmSpecDraft,
} = useFinishedStockSpecDialog({
  onValidationFailed: () => rejectFormSubmission(specFormRoot.value),
  validateAttributeDrafts,
  validateAttributeRows,
  stageRemovedSpecs: (ids) => specRows.value.filter((row) => ids.has(row.id)).forEach(stageSpecRemoval),
  validatedSpecDraftIds,
  lockSavedSpecs,
  specRows,
  specMode,
  singleSpecs,
  specGroups,
  specDialogVisible,
  confirmedSpecMode,
  confirmedLayeredFields,
  confirmedSpecDimensions,
  confirmedImageField,
  salesAttributeFields,
  createSingleSpecItem,
  createSpecValue,
  createBaseSpecRow,
  salesAttributeByKey,
});
// Release discarded batch uploads only if the edit form no longer needs them.
watch(
  () => specDialogVisible.value
    ? selectedImageGroup.value?.values.flatMap((value) => value.photo ? [value.photo.mediaId] : []) ?? []
    : [],
  (next, previous) => {
    for (const mediaId of previous) {
      if (!next.includes(mediaId) && !specRows.value.some((row) => row.specPhoto?.mediaId === mediaId)) {
        releasePendingProductMedia({ mediaId });
      }
    }
  },
);
const specImageUploading = ref(0);
const openSpecDialog = (preserveCurrent: boolean | Event = false) => {
  if (specImageUploading.value) return adminFeedback.warning('请等待规格图片上传完成');
  openSpecDraft(preserveCurrent === true);
};
const uploadSpecImage = async (item: SingleSpecItem | SpecValue, field: string, file: File) => {
  specImageUploading.value += 1;
  try {
    const media = await uploadProductMedia(file, 'image');
    const active = 'text' in item
      ? singleSpecs.value.includes(item)
      : selectedImageGroup.value?.field === field && selectedImageGroup.value.values.includes(item);
    if (!active || !specDialogVisible.value || !media.mediaId) return releasePendingProductMedia(media);
    item.photo = { field, mediaId: media.mediaId, url: media.url };
    item.imageUploaded = true;
  } catch (error) {
    adminFeedback.error(getSafeErrorMessage(error, '规格图片上传失败'));
  } finally {
    specImageUploading.value -= 1;
  }
};
const removeSpecImage = (item: SingleSpecItem | SpecValue) => {
  item.photo = undefined;
  item.imageUploaded = false;
};
const previewSpecImage = (url: string | undefined, label: string) => {
  if (!url) return;
  productPreviewType.value = 'image';
  imagePreviewSrc.value = url;
  imagePreviewTitle.value = label || '规格图片';
  imagePreviewVisible.value = true;
};
// Use the same row boundaries as the table, including sparse and read-only rows.
const imageCells = computed(() => {
  const cells = new Map<number, SpecRow[]>();
  const colKey = confirmedImageField.value;
  if (!colKey) return cells;
  const rows = salesSpecRows.value;
  for (let rowIndex = 0; rowIndex < rows.length;) {
    const { rowspan = 1 } = specRowspanAndColspan.value({ rowIndex, col: { colKey } });
    const members = rows.slice(rowIndex, rowIndex + rowspan).filter((row) => !row.removedSpec);
    if (members.length) cells.set(rows[rowIndex].id, members);
    rowIndex += Math.max(1, rowspan);
  }
  return cells;
});
const listPicture = (row: SpecRow, field: string) => {
  const targets = row.removedSpec ? [] : field === 'specText' ? [row] : imageCells.value.get(row.id) ?? [];
  const photo = row.specPhoto ?? targets.find((member) => member.specPhoto?.field === field)?.specPhoto;
  const label = String(row[field] || '商品规格');
  const src = photo?.field === field ? photo.url ?? '' : '';
  const apply = (image?: SpecRow['specPhoto']) => {
    if (!targets.length || !formPageVisible.value || saving.value) return false;
    const current = new Set(specRows.value);
    if (targets.some((member) => !current.has(member))) return false;
    if (field !== 'specText' && field !== confirmedImageField.value) return false;
    for (const member of targets) member.specPhoto = image;
    return true;
  };
  return {
    src, label, readonly: !targets.length || saving.value || specImageUploading.value > 0,
    onPreview: () => previewSpecImage(src, label),
    onRemove: () => apply(),
    upload: async (file: File) => {
      if (!targets.length || specImageUploading.value || saving.value) return;
      specImageUploading.value += 1;
      try {
        const media = await uploadProductMedia(file, 'image');
        if (!media.mediaId || !apply({ field, mediaId: media.mediaId, url: media.url })) {
          releasePendingProductMedia(media);
        }
      } catch (error) {
        adminFeedback.error(getSafeErrorMessage(error, '规格图片上传失败'));
      } finally {
        specImageUploading.value -= 1;
      }
    },
  };
};
const confirmCreateSpec = () => {
  if (specImageUploading.value) return adminFeedback.warning('请等待规格图片上传完成');
  const firstCreation = specRows.value.length === 0 || specModeChanged.value;
  const result = confirmSpecDraft();
  if (firstCreation && !specDialogVisible.value) newSpecsAwaitingSubmit.value = true;
  return result;
};
const operationLogsVisible = ref(false);
const canViewOperationLogs = computed(() =>
  hasPermission(getLoginUser(), `${productPermissionPrefix.value}.operation-log.view`),
);
const batchQuantityValid = computed(() => validBatchQuantity(batchFillForm.quantity, batchFillMatchedRows.value));
const openPriceDrawer = () => {
  resetBatchFillState();
  priceDrawerVisible.value = true;
};
const closePriceDrawer = () => {
  priceDrawerVisible.value = false;
};
const resetBatchFillState = () => {
  batchFillSubmitted.value = false;
  batchSalesAttributes.value = Object.fromEntries(salesAttributeFields.value.map((field) => [field.key, '']));
  batchFilterFields.value.forEach((field) => {
    batchFillFilters[field] = [];
  });
  Object.assign(batchFillForm, createEmptyBatchFillForm());
};
const toggleBatchFilterValue = (field: BatchFilterField, value: string) => {
  const values = batchFillFilters[field] ?? [];
  batchFillFilters[field] = values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
};
const clearBatchFilterField = (field: BatchFilterField) => {
  batchFillFilters[field] = [];
};
const savePriceDrawer = () => {
  {
    batchFillSubmitted.value = true;
    if (String(batchFillForm.cost ?? '').trim() && !isValidSpecPriceNumber(batchFillForm.cost)) {
      return rejectFormSubmission(priceFormRoot.value);
    }
    if (!batchQuantityValid.value) {
      return rejectFormSubmission(priceFormRoot.value);
    }
    if (
      batchEditableSalesFields.value.some((field) =>
        templateAttributeError(field, batchSalesAttributes.value[field.key], { optional: true }),
      )
    )
      return rejectFormSubmission(priceFormRoot.value);
    const matchedIds = new Set(batchFillMatchedRows.value.map((row) => row.id));
    if (!matchedIds.size) {
      adminFeedback.warning('当前条件下没有可批量填写的规格');
      return;
    }
    const attributes = Object.fromEntries(
      batchEditableSalesFields.value
        .filter((field) => batchSalesAttributes.value[field.key]?.trim())
        .map((field) => [field.key, formatAttributeInput(field, batchSalesAttributes.value[field.key])]),
    );
    specRows.value = specRows.value.map((row) => {
      return matchedIds.has(row.id)
        ? {
            ...row,
            ...attributes,
            cost: batchFillForm.cost || row.cost,
            guideCoefficient:
              batchFillForm.guideCoefficient ||
              (batchFillForm.guide && Number(batchFillForm.cost || row.cost) > 0
                ? (Number(batchFillForm.guide) / Number(batchFillForm.cost || row.cost)).toFixed(2)
                : row.guideCoefficient),
            guide:
              batchFillForm.guide ||
              ((batchFillForm.cost || batchFillForm.guideCoefficient) &&
              decimalNumber(batchFillForm.cost || row.cost) !== null &&
              decimalNumber(batchFillForm.guideCoefficient || row.guideCoefficient) !== null
                ? (
                    Number(batchFillForm.cost || row.cost) *
                    Number(batchFillForm.guideCoefficient || row.guideCoefficient)
                  ).toFixed(2)
                : row.guide),
            quantity: batchFillForm.quantity ?? row.quantity,
          }
        : row;
    });
    adminFeedback.success(`已批量填充 ${matchedIds.size} 条规格`);
  }
  closePriceDrawer();
};
const stageSpecRemoval = (row: SpecRow) => {
  if (row.reactivatedFromSkuId != null) return;
  const dimensionKeys = row.mode === 'layered' ? [...confirmedLayeredFields.value] : [];
  const savedDimensions = row.skuId != null ? editingProduct.value?.specDimensions : undefined;
  const leaf = savedDimensions?.at(-1)?.key ?? dimensionKeys.at(-1);
  const peers = new Set((leaf == null ? [] : specRows.value.filter((item) =>
    item.id !== row.id && String(item[leaf] ?? '').trim() === String(row[leaf] ?? '').trim())).map(sourceRowIdentity));
  const firstGroupKey = dimensionKeys.length > 1 ? savedDimensions?.[0]?.key ?? dimensionKeys[0] : undefined;
  const firstValue = firstGroupKey == null ? '' : String(row[firstGroupKey] ?? '').trim();
  const firstGroupIds = firstGroupKey == null ? undefined : new Set(specRows.value.filter((item) =>
    item.id !== row.id && firstValue && String(item[firstGroupKey] ?? '').trim() === firstValue,
  ).map(sourceRowIdentity));
  if (row.skuId != null) {
    stagedRemovalPeers.value.set(row.skuId, { ids: peers, leaf, firstGroupKey, firstGroupIds, photo: row.specPhoto });
  } else {
    deletedSpecDrafts.value.set(row.id, {
      row: {
        ...row,
        removedSpec: { skuId: -row.id, state: 'removed', handled: true, snapshot: { deletedDraft: true } },
      },
      dimensionKeys,
      peers,
      firstGroupKey,
      firstGroupIds,
    });
  }
};
const deleteSpec = (id: number) => {
  const row = specRows.value.find((item) => item.id === id);
  if (!row) return;
  if (specRows.value.length === 1) {
    adminFeedback.warning('至少保留一个规格');
    return;
  }
  stageSpecRemoval(row);
  specRows.value = specRows.value.filter((item) => item.id !== id);
};
const reactivateSpec = (row: SpecRow) => {
  if (row.skuId == null || !row.removedSpec || specRows.value.some((item) => item.reactivatedFromSkuId === row.skuId)) return;
  if (!specRows.value.length) {
    confirmedSpecMode.value = row.mode;
    if (row.mode === 'layered' && !confirmedSpecDimensions.value.length) {
      confirmedSpecDimensions.value = copySpecDimensions(displaySpecDimensions.value);
      confirmedLayeredFields.value = confirmedSpecDimensions.value.map((dimension) => dimension.key as LayeredSpecField);
    }
  }
  const mode = confirmedSpecMode.value;
  const restored: SpecRow = {
    ...row,
    skuId: undefined,
    removedSpec: undefined,
    reactivatedFromSkuId: row.skuId,
    mode,
    specText: mode === 'single' ? row.specText : '',
  };
  const field = mode === 'single' ? 'specText' : confirmedImageField.value;
  restored.specPhoto = row.specPhoto?.field === field ? row.specPhoto : undefined;
  specRows.value = mergeRemovedSpecRows(specRows.value, [restored], sourceSkuOrder);
};
const cancelSpecReactivation = (row: SpecRow) => {
  if (specRows.value.length === 1 && stagedRemovalPeers.value.size) {
    adminFeedback.warning('至少保留一个规格');
    return;
  }
  specRows.value = specRows.value.filter((item) => item.id !== row.id);
};
const validateProductForm = () => {
  if (
    (editingProduct.value
      ? !editingProduct.value.attributeTemplateSnapshot
      : !newProductBindings.value[0]?.templateVersionId)
  ) {
    return [
      {
        kind: 'error' as const,
        message: editingProduct.value ? '商品属性版本尚未绑定，请核对后重试' : '该类目尚无已发布属性模板，请先发布模板',
        tab: 'base' as const,
      },
    ];
  }
  const issues = finishedStockFormIssues({
    commodityLabel: commodity.shortLabel,
    client: 'supply-chain',
    operationsEdit: false,
    specMode: confirmedSpecMode.value,
    specDimensionsCount: confirmedSpecDimensions.value.length,
    layeredFields: confirmedLayeredFields.value,
    specRows: specRows.value,
    priceLevelIds: [],
    form: productForm,
    attributeFields: attributeFields.value,
    salesAttributeFields: salesAttributeFields.value,
    mainImageMediaId: mainImageMedia.value?.mediaId,
    videoMediaId: videoMedia.value?.mediaId,
    categoryId: selectedCategoryId.value,
    editingProduct: editingProduct.value != null,
    previousProduct: editingProduct.value ?? undefined,
  });
  for (const field of attributeFields.value) {
    const message = attributeMessage(field, productForm[field.key]);
    if (message) issues.push({ kind: 'warning', message, tab: 'base' });
  }
  for (const row of specRows.value)
    for (const field of salesAttributeFields.value) {
      const message = attributeMessage(field, row[field.key], row);
      if (message) issues.push({ kind: 'warning', message, tab: 'sales' });
    }
  salesSpecificationFeedback.clear();
  if (!issues.length) return issues;
  const issue = issues.find((item) => item.kind === 'error' && !item.tab);
  if (issue) {
    salesSpecificationFeedback.reject(
      'specifications',
      [confirmedSpecMode.value, confirmedSpecDimensions.value, specRows.value],
      issue.message,
    );
  }

  return issues;
};
const specVariantLabel = (row: SpecRow) =>
  row.specText.trim() ||
  (confirmedSpecMode.value === 'layered'
    ? confirmedLayeredFields.value
    : salesAttributeFields.value.map((field) => field.key)
  )
    .map((key) => String(row[key] ?? '').trim())
    .filter(Boolean)
    .join(' / ') ||
  '未命名规格';
const removedPhotoChanges = () => {
  const active = new Set(specRows.value.map(sourceSkuOrder));
  const changes: NonNullable<FinishedProductPayload['removedSpecImages']> = {};
  for (const row of originalSpecRows.value) {
    if (row.skuId == null || active.has(row.skuId)) continue;
    const removed = stagedRemovalPeers.value.get(row.skuId);
    if (!removed) continue;
    const { photo } = removed;
    if (photo?.mediaId === row.specPhoto?.mediaId && photo?.field === row.specPhoto?.field) continue;
    changes[row.skuId] = photo ? { field: photo.field, mediaId: photo.mediaId } : null;
  }
  return Object.keys(changes).length ? { removedSpecImages: changes } : {};
};
const buildProductPayloadFromForm = (): Omit<FinishedProductPayload, 'status'> => ({
  templateVersionId: editingProduct.value?.templateVersionId ?? newProductBindings.value[0]?.templateVersionId,
  templateRevision: editingProduct.value?.templateRevision ?? newProductBindings.value[0]?.templateRevision,
  expectedSpecRevision: editingProduct.value?.specRevision,
  ...removedPhotoChanges(),
  ...buildFinishedProductPayload({
    totalStock: totalStock.value,
    form: productForm,
    specRows: specRows.value,
    categoryId: selectedCategoryId.value,
    supplierId: supplierIdByName(productForm.supplier),
    mainImageMediaId: mainImageMedia.value!.mediaId!,
    mainImageMediaIds: mainImages.value.map((image) => image.mediaId!),
    videoMediaId: videoMedia.value!.mediaId!,
    attributeFields: attributeFields.value,
    salesAttributeFields: salesAttributeFields.value,
    specMode: confirmedSpecMode.value,
    specDimensions: activeSpecDimensions.value,
    variantLabel: specVariantLabel,
    previousProduct: editingProduct.value ?? undefined,
    originalSpecRows: originalSpecRows.value,
    deletedSpecDrafts: [...deletedSpecDrafts.value.values()].map(({ row, dimensionKeys, peers, firstGroupIds }) => ({
      row,
      dimensionKeys,
      peerVariantIndexes: specRows.value.flatMap((variant, index) =>
        peers.has(sourceRowIdentity(variant)) ? [index] : [],
      ),
      firstGroupVariantIndexes: firstGroupIds && specRows.value.flatMap((variant, index) =>
        firstGroupIds.has(sourceRowIdentity(variant)) ? [index] : [],
      ),
    })),
    removalPeerSkuIds: (row) => {
      const identity = sourceRowIdentity(row);
      return [...stagedRemovalPeers.value]
        .filter(([, peers]) => peers.ids.has(identity) || peers.firstGroupIds?.has(identity))
        .map(([skuId]) => skuId);
    },
  }),
});
const upsertStockItem = (record: FinishedProductRecord) => {
  const nextItem = toStockItem(record);
  const index = dataItems.value.findIndex((item) => item.id === record.id);
  if (index >= 0) dataItems.value[index] = nextItem;
  else dataItems.value.unshift(nextItem);
  return nextItem;
};
const rejectProductForm = (issues: ReturnType<typeof finishedStockFormIssues>) => {
  if (issues.every((issue) => issue.operation)) {
    adminFeedback.warning(issues[0].message);
    return;
  }
  return rejectFormSubmission(productFormRoot.value, {
    reveal: (field) => {
      const key = field.closest('[id^="finished-product-"]')?.id.replace('finished-product-', '');
      if (key === 'description' || key === 'base' || key === 'sales') activeFormSection.value = key;
    },
  });
};
const productFieldErrors = useBoundServerFields(formPageVisible, productFormRoot, () => ({
  ...(formPageMode.value === 'create' ? { categoryId: selectedCategoryId.value } : {}),
  name: productForm.name,
  detail: productForm.detail,
  supplierId: productForm.supplier,
  mainImageMediaIds: mainImageSlots.value.map(item => item?.mediaId),
  videoMediaId: videoMedia.value?.mediaId,
  variants: specRows.value,
}), {
  reveal: field => {
    const section = field.closest('[id^="finished-product-"]')?.id.replace('finished-product-', '');
    if (section === 'base' || section === 'sales' || section === 'description') activeFormSection.value = section;
  },
});
const submitProductForm = async () => {
  if (specImageUploading.value) return adminFeedback.warning('请等待规格图片上传完成');
  newSpecsAwaitingSubmit.value = false;
  submitAttempted.value = true;
  if (detailMediaUploading.value) {
    adminFeedback.warning('请等待详情媒体上传完成');
    return;
  }
  try {
    await refreshCategoryAttributeBindings();
  } catch {
    adminFeedback.error('商品属性模板刷新失败，请重试');
    return;
  }
  if (specImageUploading.value) return adminFeedback.warning('请等待规格图片上传完成');
  const issues = validateProductForm();
  if (issues.length) return rejectProductForm(issues);
  const reportFieldError = productFieldErrors.begin();
  const isCreate = formPageMode.value !== 'edit' || !editingProduct.value;
  saving.value = true;
  try {
    const payload = buildProductPayloadFromForm();
    let canRecover = false;
    if (formPageMode.value === 'edit' && editingProduct.value) {
      const updated = await editFinishedProduct(editingProduct.value.id, payload);
      const saved = upsertStockItem(updated);
      canRecover = saved.status === 'soldOut' && rowActions(saved).some((action) => action.id !== 'edit');
    } else {
      const created = await createFinishedProduct({
        ...payload,
        status: productForm.shelfNow === 'now' ? 'selling' : 'warehouse',
      });
      upsertStockItem(created);
    }
    pendingUploadedMediaIds.forEach((mediaId) => {
      void releaseTemporaryFinishedProductMedia(mediaId).catch(() => undefined);
    });
    pendingUploadedMediaIds.clear();
    formPageVisible.value = false;
    if (isCreate) {
      adminFeedback.created(payload.name);
    } else if (canRecover) {
      adminFeedback.success('已保存，商品仍在“已售完”。可在列表中手动操作。');
    } else {
      adminFeedback.actionSuccess({ action: '修改' });
    }
  } catch (error) {
    if (await reportFieldError(error)) return;
    adminFeedback.error(error instanceof Error ? error.message : '商品提交失败');
  } finally {
    saving.value = false;
  }
};
const openReasonDialog = (_type: 'offShelf', product: StockItem | null, isBatch: boolean) => {
  reasonState.product = product;
  reasonState.isBatch = isBatch;
  reasonForm.reason = '';
  reasonForm.detail = '';
  reasonDialogVisible.value = true;
};
const closeReasonDialog = () => {
  reasonDialogVisible.value = false;
};
const beginReasonFeedback = useServerFields(
  () => reasonDialogVisible.value, reasonFormRoot, () => ({ ...reasonForm }),
  (key, message) => reasonFeedback.reject(key, reasonForm[key as keyof typeof reasonForm], message),
);
const submitReason = async () => {
  if (!reasonForm.reason) {
    reasonFeedback.reject('reason', reasonForm.reason, '请选择下架原因');
    return rejectFormSubmission(reasonFormRoot.value);
  }
  const reportFieldError = beginReasonFeedback();
  saving.value = true;
  try {
    if (reasonState.isBatch) {
      // Snapshot retention writes media references; complete each transaction before the next product.
      for (const id of [...selectedKeys.value]) {
        await updateProductStatus(id, 'offShelf', reasonForm.reason, reasonForm.detail.trim());
        selectedKeys.value = selectedKeys.value.filter((selectedId) => selectedId !== id);
      }
      adminFeedback.success('已批量下架');
    } else if (reasonState.product) {
      await updateProductStatus(reasonState.product.id, 'offShelf', reasonForm.reason, reasonForm.detail.trim());
      adminFeedback.success('商品已下架');
    }
    closeReasonDialog();
  } catch (error) {
    if (await reportFieldError(error)) return;
    closeReasonDialog();
    adminFeedback.error(error instanceof Error ? error.message : '操作失败');
  } finally {
    saving.value = false;
  }
};
const openConfirm = (type: ConfirmType, product: StockItem | null, content: string) => {
  confirmState.type = type;
  confirmState.product = product;
  confirmState.content = content;
  confirmDialogVisible.value = true;
};
const closeConfirmDialog = () => {
  confirmDialogVisible.value = false;
};
const detailAttributeNames = computed(() => {
  const product = formPageVisible.value ? editingProduct.value : detailProduct.value;
  return Object.fromEntries(
    product?.attributeTemplateSnapshot
      ? product.attributeTemplateSnapshot.map((attribute) => [`attribute_${attribute.attributeId}`, attribute.name])
      : productAttributes.value.map((attribute) => [`attribute_${attribute.id}`, attribute.name]),
  );
});
const openProductEditor = async (row: StockItem) => {
  const request = preparation.start();
  try {
    const latest = (await listFinishedProducts()).find((product) => product.id === row.id);
    if (!request.current()) return;
    if (!latest) {
      adminFeedback.error('商品不存在，请刷新列表');
      return;
    }
    const product = toStockItem(latest);
    if (product.status !== row.status || !rowActions(product).some((action) => action.id === 'edit')) {
      adminFeedback.warning('商品状态或权限已变化，请刷新列表核对。');
      return;
    }
    openFormPage('edit', product);
  } catch (error) {
    if (!request.current()) return;
    adminFeedback.error(getSafeErrorMessage(error, '商品资料加载失败'));
  } finally {
    request.finish();
  }
};
const detailRequest = useContentRequest();
const detailIndicator = detailRequest.indicator;
const openRecycleDetail = async (row: StockItem) => {
  const request = detailRequest.start();
  try {
    const latest = (await listFinishedProducts()).find((product) => product.id === row.id);
    if (!request.current()) return;
    if (!latest) {
      adminFeedback.error('商品不存在，请刷新列表');
      return;
    }
    if (latest.effectiveStatus !== 'recycle' || !hasFinishedAction('detail', 'recycle')) {
      adminFeedback.warning('商品状态或权限已变化，请刷新列表核对。');
      return;
    }
    detailProduct.value = toStockItem(latest);
    detailDialogVisible.value = true;
  } catch {
    if (request.current()) adminFeedback.error('商品详情加载失败，请重试');
  } finally {
    request.finish();
  }
};
const closeDetailDialog = () => {
  detailRequest.cancel();
  detailDialogVisible.value = false;
  detailProduct.value = null;
};
const openProductMediaPreview = (media: Pick<AdminMediaValue, 'url'> | undefined, type: 'image' | 'video') => {
  if (!media?.url) return;
  productPreviewType.value = type;
  imagePreviewSrc.value = media.url;
  imagePreviewTitle.value = type === 'image' ? '商品主图' : '商品视频';
  imagePreviewVisible.value = true;
};
const openImagePreview = (row: StockItem) => {
  productPreviewType.value = 'image';
  imagePreviewSrc.value = row.image || defaultImage;
  imagePreviewTitle.value = `${row.name} · 商品主图`;
  imagePreviewVisible.value = true;
};
const closeImagePreview = () => {
  imagePreviewVisible.value = false;
  imagePreviewSrc.value = '';
};
const updateProductStatus = async (id: number, status: StockStatus | 'offShelf', reason?: string, detail?: string) => {
  const item = dataItems.value.find((product) => product.id === id);
  if (!item) return;
  const afterStock = status === 'soldOut' ? 0 : item.stock;
  const updated = await updateFinishedProduct(
    id,
    toProductPayload(item, {
      status: status === 'offShelf' ? 'warehouse' : status,
      operation: status === 'offShelf' ? 'offShelf' : undefined,
      stock: afterStock,
      offShelfReason: status === 'offShelf' ? reason : undefined,
      offShelfDetail: status === 'offShelf' ? detail : undefined,
    }),
  );
  upsertStockItem(updated);
};
const refreshAfterBatch = async () => {
  await loadInventoryData();
  currentPagination.value.current = Math.min(
    currentPagination.value.current,
    Math.max(1, Math.ceil(filteredData.value.length / currentPagination.value.pageSize)),
  );
};

const recoverProducts = async (source: 'soldOut' | 'recycle', target: 'warehouse' | 'selling', product: StockItem | null) => {
  const ids = product ? [product.id] : [...selectedKeys.value];
  const result = await recoverSupplyProducts(
    commodity.scope === 'accessory' ? 'accessory-products' : 'finished-products', ids, source, target,
  );
  selectedKeys.value = [];
  ids.forEach((id) => delete shelfErrors[id]);
  closeConfirmDialog();
  const operation = target === 'selling' ? '上架' : '放回仓库';
  const failure = result.failures[0];
  if (product) {
    if (!failure) adminFeedback.success(`已${operation}`);
    else if (failure.code === 'MOVED_TO_SOLD_OUT') adminFeedback.warning('未放回仓库。' + failure.reason);
    else if (failure.code === 'UNKNOWN') adminFeedback.warning(failure.reason);
    else adminFeedback.error(`未${operation}。${failure.reason}`);
  } else if (source === 'recycle' && !failure) {
    adminFeedback.success(`已放回仓库 ${result.successCount} 件商品`);
  } else {
    recycleRestoreResult.value = source === 'recycle';
    batchOperation.value = operation;
    allBatchResult.value = result;
    allBatchResultVisible.value = true;
  }
  await refreshAfterBatch();
};

const handleConfirm = async () => {
  if (saving.value) return;
  const type = confirmState.type;
  const product = confirmState.product;
  const selectedCount = selectedKeys.value.length;
  let recycleCount = 0;
  saving.value = true;
  try {
    recycleRestoreResult.value = false;
    const source = product?.status ?? activeTab.value;
    if ((source === 'soldOut' && ['shelf', 'batchShelf', 'restore', 'batchRestore'].includes(type))
      || (source === 'recycle' && (type === 'restore' || type === 'batchRestore'))) {
      await recoverProducts(source, type === 'shelf' || type === 'batchShelf' ? 'selling' : 'warehouse', product);
      return;
    }
    if (type === 'shelf' && product) {
      await updateProductStatus(product.id, 'selling');
    } else if (type === 'delete' && product) {
      await updateProductStatus(product.id, 'recycle');
    } else if (type === 'purge' && product) {
      await deleteFinishedProduct(product.id);
      dataItems.value = dataItems.value.filter((item) => item.id !== product.id);
    } else if (type === 'batchShelf' || type === 'batchDelete') {
      const ids = [...selectedKeys.value];
      batchOperation.value = type === 'batchDelete' ? '删除' : '上架';
      try {
        allBatchResult.value =
          type === 'batchDelete'
            ? await deleteProductsBatch(
                commodity.scope === 'accessory' ? 'accessory-products' : 'finished-products',
                ids,
              )
            : await shelfProductsFromAll(
                commodity.scope === 'accessory' ? 'accessory-products' : 'finished-products',
                ids,
              );
      } catch (error) {
        adminFeedback.error(batchRequestError(error, batchOperation.value));
        return;
      }
      selectedKeys.value = [];
      ids.forEach((id) => delete shelfErrors[id]);
      closeConfirmDialog();
      allBatchResultVisible.value = true;
      await refreshAfterBatch();
      return;
    } else if (type === 'batchPurge') {
      await Promise.all(selectedKeys.value.map((id) => deleteFinishedProduct(id)));
      const selected = new Set(selectedKeys.value);
      dataItems.value = dataItems.value.filter((item) => !selected.has(item.id));
      selectedKeys.value = [];
    } else if (type === 'clearRecycle') {
      const result = await clearProductRecycle();
      recycleCount = result.successCount;
      if (result.failureCount) {
        batchOperation.value = '删除';
        allBatchResult.value = result;
        allBatchResultVisible.value = true;
      }
      selectedKeys.value = [];
      await loadInventoryData();
    }
    closeConfirmDialog();
    if ((type === 'delete' || type === 'purge') && product) {
      adminFeedback.deleted(product.name);
    } else if (type === 'batchPurge') {
      adminFeedback.deleted(`${selectedCount} 个商品`);
    } else if (type === 'clearRecycle') {
      if (!allBatchResultVisible.value) adminFeedback.deleted(`${recycleCount} 个回收站商品`);
    } else {
      adminFeedback.success('操作已完成');
    }
  } catch (error) {
    adminFeedback.error(error instanceof Error ? error.message : '操作失败');
  } finally {
    saving.value = false;
  }
};
operations.onInvalidate(closeConfirmDialog);

const contentLoading = listRequest.indicator;
const saveIndicator = useDelayedLoading(() => Boolean(saving.value));

const { pending: submitReasonPending, run: submitReasonOnce } = usePendingAction(submitReason);
const submitReasonButton = useDialogLoading(() => reasonDialogVisible.value, () => dialogButtonProps('off-shelf', operationConfirmation('下架', reasonState.isBatch), { loading: submitReasonPending.value }));
</script>

<style scoped src="../shared/index.css"></style>
<style scoped>
.spec-group-head {
  justify-content: flex-start;
  gap: var(--td-comp-margin-xl);
}
.single-spec-row, .with-images .layered-value-row {
  grid-template-columns: auto auto minmax(0, 1fr) auto auto;
}

.spec-row-action .spec-row-cancel {
  color: var(--td-text-color-secondary);
  font-size: var(--td-font-size-link-medium);
  padding-inline: 0;
  border-inline-width: 0;
}
</style>
