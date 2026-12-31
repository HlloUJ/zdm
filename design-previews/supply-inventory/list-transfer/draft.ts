import { computed, inject, nextTick, onMounted, reactive, ref, watch, type InjectionKey } from 'vue'
import { organisations } from '../receipt/locations'
import { describe, type Position } from '../simple/detail'
import { distribution } from '../simple/distribution'
import { count, own, type Sku } from '../simple/stock'
import { positiveQuantity } from '../simple/positiveQuantity'
import { transferLimit, transferStock } from '../simple/transfer'
import { useTransferLocation } from '../simple/transferLocation'
import { siteName } from '../simple/receive'

export const plans = ['01', '02', '03', '04', '05'] as const
export type Plan = typeof plans[number]
export const plan = plans.find(id => id === new URLSearchParams(location.search).get('plan')) ?? '01'
export type Line = Position & { quantity: string; limit: number }
export type Source = {
  id: number; name: string; address: string; total: number; limit: number
  lines: Line[]; selected: boolean
}
export function lineError(line: Line) {
  if (!line.quantity) return ''
  if (!positiveQuantity.test(line.quantity)) return '请输入大于 0 的整数'
  return Number(line.quantity) > line.limit ? '超过可调拨数量' : ''
}
export const amount = (line: Line) => lineError(line) ? 0 : Number(line.quantity)
export const subtotal = (site: Source) => site.lines.reduce((sum, line) => sum + amount(line), 0)
export const over = (site: Source) => site.lines.some(lineError)
export const entered = (site: Source) => site.lines.some(line => !!line.quantity)
const sameAddress = (a: string, b: string) => !!a && a.replace(/\s/g, '') === b.replace(/\s/g, '')

export function useTransferDraft(product: Sku, example: boolean) {
  const location = useTransferLocation(product)
  const { draft, destination, manual } = location
  const explicit = plan === '03' || plan === '04'
  const sites = reactive<Source[]>(distribution(describe(product).positions)[0].sites.map((site, id) => {
    const lines = site.rows.map(row => {
      const limit = Math.max(0, transferLimit(product, row))
      const proposed = row.stockType === own ? (id === 0 ? 2 : 3) : 5
      const sample = example && limit && (id === 0 || site.first.place === '供应商')
      return { ...row, limit, quantity: sample ? String(Math.min(limit, proposed)) : '' }
    })
    return {
      id, name: site.warehouse, address: site.first.address, total: site.total, lines,
      selected: lines.some(line => !!line.quantity), limit: lines.reduce((s, line) => s + line.limit, 0),
    }
  }))
  const first = sites.find(site => site.limit > 0)!
  const active = ref((example && sites.find(site => site.lines.length > 1 && site.limit)) || first)
  const step = ref(0)
  const attempted = ref(false)
  const checking = ref(false)
  const panel = ref<HTMLElement>()
  const added = ref(sites.filter(site => site.selected))
  const displayed = computed(() => plan === '04' ? added.value : sites.filter(site => !explicit || site.selected))
  const used = computed(() => displayed.value.filter(site => subtotal(site) > 0))
  const moves = computed(() => used.value.flatMap(site => site.lines.filter(line => amount(line) > 0)))
  const total = computed(() => moves.value.reduce((n, row) => n + amount(row), 0))
  const paid = computed(() => moves.value.reduce((n, row) => n + (row.stockType === own ? amount(row) : 0), 0))
  const excess = computed(() => displayed.value.some(over))
  const missing = computed(() => explicit && displayed.value.find(site => !entered(site)))
  const target = computed(() => destination.value ? siteName(product, destination.value) : '')
  const targetStock = computed(() => count(product, bin => bin.warehouse === target.value))
  const excluded = (site: Source) => explicit ? site.selected : entered(site)
  const hits = (site: Source) => site.name === target.value || (manual.value && !!destination.value &&
    sameAddress(site.address, destination.value.address))
  const blocked = (site: Source) => hits(site) && !excluded(site)
  const conflict = computed(() => sites.some(site => excluded(site) && hits(site)))
  const choices = computed(() => location.options.value.filter(option => {
    if (!draft.place || option.value === '其他') return true
    const name = siteName(product, { place: draft.place, site: option.value, organisation: draft.organisation, address: '' })
    return sites.some(site => site.limit && site.name !== name) && !sites.some(site => site.name === name && excluded(site))
  }))
  const locationErrors = computed(() => {
    const errors = { ...location.errors.value }
    if (conflict.value) errors[manual.value ? 'street' : 'site'] = '调入地点不能与调出地点相同，请重新选择'
    return errors
  })
  const needsSource = computed(() => !excess.value && (!total.value || !!missing.value))
  const sourceMessage = computed(() => !attempted.value || !needsSource.value ? '' :
    !displayed.value.length ? '请选择调出地点' : missing.value ? '请填写所选地点的调拨数量' : '请至少填写一处调拨数量')
  const invalidTarget = computed(() => !destination.value || !!Object.keys(locationErrors.value).length)

  watch(() => draft.place, place => {
    if (place !== '供应商') return
    const keys = new Set(moves.value.map(row => row.providerKey || organisations.find(i => i.name === row.provider)?.key))
    if (keys.size === 1) draft.organisation = [...keys][0] || ''
  })
  watch(target, () => {
    if (blocked(active.value)) active.value = sites.find(site => !blocked(site) && site.limit) ?? active.value
  })
  onMounted(async () => {
    if (!example) return
    draft.place = '装点猫仓库'
    await nextTick()
    draft.site = '厦门周转仓'
    draft.note = '按购买状态分开打包，送至厦门周转仓'
  })

  function toggle(site: Source, checked: boolean) {
    if (site.selected === checked || !site.limit || (checked && blocked(site))) return
    site.selected = checked
    if (plan !== '04') return
    if (checked) added.value.push(site)
    else {
      added.value = added.value.filter(s => s.id !== site.id)
      site.lines.forEach(row => { row.quantity = '' })
    }
  }
  async function focusProblem() {
    const issue = displayed.value.find(over) || missing.value
    if (issue) active.value = issue
    await nextTick()
    const el = panel.value?.querySelector<HTMLElement>('[data-problem]') ??
      panel.value?.querySelector<HTMLElement>('[data-quantity] input:not(:disabled), [data-add-source] input, .move-choice input')
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    const input = el?.matches('input') ? el : el?.querySelector<HTMLElement>('input:not(:disabled)')
    input?.focus({ preventScroll: true })
  }
  function review() {
    attempted.value = true
    const firstStep = plan === '05' && step.value === 0
    if (excess.value || needsSource.value || (!firstStep && invalidTarget.value)) {
      void focusProblem()
      return false
    }
    attempted.value = false
    if (firstStep) {
      step.value = 1
      if (panel.value) panel.value.scrollTop = 0
    } else checking.value = true
    return true
  }
  // Reuse the detail transfer for each origin. Publish the in-memory copy only if the whole batch succeeds.
  function save() {
    if (!checking.value || excess.value || needsSource.value || invalidTarget.value || !destination.value) return false
    const next: Sku = { ...product, bins: product.bins.map(bin => ({ ...bin })), sites: { ...product.sites },
      warehouses: [...product.warehouses], history: [...product.history] }
    for (const line of moves.value) {
      if (!transferStock(next, line, destination.value, amount(line), draft.note)) return false
    }
    Object.assign(product, next)
    checking.value = false
    return true
  }
  return reactive({
    product, sites, active, displayed, used, total, paid, step, attempted, checking, panel,
    draft, partner: location.partner, custodian: location.custodian, siteTitle: location.siteTitle,
    manual, address: location.knownAddress, choices, target, targetStock, destination,
    excess, blocked, conflict, locationErrors, needsSource, sourceMessage, toggle, review, save,
  })
}

export const batchKey: InjectionKey<ReturnType<typeof useTransferDraft>> = Symbol('transfer-draft')
export const useBatch = () => inject(batchKey)!
