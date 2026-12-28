import { computed, ref, watch } from 'vue'
import { getChinaRegionLabel } from '@/utils/chinaRegions'
import { lookup, ownSites, type Place } from '../receipt/locations'
import { describe } from './detail'
import { distribution } from './distribution'
import { siteName, type Allocation, type Destination } from './receive'
import { count, type Sku } from './stock'

export type ReceiptRow={
  id:number; warehouse:string; address:string; total:number
  selected:boolean; quantity?:number|string
  place:Place|''; organisation:string; followProvider:boolean
  site:string; regionCode:string; street:string
}

export function chooseSite(row:ReceiptRow, site:string) {
  row.site=site
  row.regionCode=''
  row.street=''
}
export function chooseUnit(row:ReceiptRow, key:string, follow=false) {
  row.followProvider=follow
  if(row.organisation===key) return
  row.organisation=key
  chooseSite(row,'')
}
export function selectRow(row:ReceiptRow, value:boolean) {
  row.selected=value
  if(!value) row.quantity=undefined
}

function directory(row:ReceiptRow):Record<string,string> {
  if(!row.place) return {}
  if(row.place==='供应商') return lookup(row.organisation)?.sites??{}
  return ownSites[row.place]
}

function destination(row:ReceiptRow):Destination|undefined {
  const {place,organisation,site,street,regionCode}=row
  if(!place || !site || (place==='供应商' && !lookup(organisation))) return
  let address=directory(row)[site]
  if(site==='其他') {
    const region=regionCode && getChinaRegionLabel(regionCode)
    if(!region || !street.trim()) return
    address=region+street.trim()
  }
  if(address) return {place,organisation,site,address}
}

function missingSite(row:ReceiptRow) {
  if(!row.place) return '请选择存放位置'
  if(row.place==='供应商' && !row.organisation) return '请选择存放单位'
  if(row.site==='其他') return row.regionCode?'请输入详细地址':'请选择省市区'
  return '请选择详细位置'
}

const addressKey=(text:string)=>text.replace(/\s/g,'')

export function useReceiptBatch(product:Sku,provider:()=>string) {
  let sequence=0
  function line(warehouse='',address='',total=0):ReceiptRow {
    return {id:++sequence,warehouse,address,total,selected:!warehouse,place:'',organisation:'',
      followProvider:true,site:'',regionCode:'',street:''}
  }
  // One choice per location, including fully held balances. Empty fixture bins are not stocked sites.
  const current=distribution(describe(product).positions)[0].sites
  const rows=ref(current.map(site=>line(site.warehouse,site.first.address,site.total)))
  function add(){ rows.value.push(line()) }
  if(!current.length) add()
  const existing=computed(()=>rows.value.filter(row=>row.warehouse))
  const selected=computed(()=>rows.value.filter(row=>row.selected))
  function choosePlace(row:ReceiptRow, place:Place) {
    row.place=place
    chooseUnit(row,place==='供应商'?provider():'',true)
    chooseSite(row,'')
  }
  watch(provider,key=>{
    for(const row of rows.value) {
      if(row.place==='供应商' && row.followProvider) chooseUnit(row,key,true)
    }
  })

  // All current sites remain available via their checkbox, never as a second new row.
  function options(row:ReceiptRow) {
    const {place,organisation}=row
    if(!place) return []
    const used=new Set(existing.value.map(other=>other.warehouse))
    for(const other of rows.value) {
      if(other===row || other.warehouse || other.site==='其他') continue
      const item=destination(other)
      if(item) used.add(siteName(product,item))
    }
    const options=Object.entries(directory(row)).map(([site,address])=>({
      value:site,label:site,disabled:used.has(siteName(product,{place,organisation,site,address})),
    }))
    if(row.organisation) options.push({value:'其他',label:'其他',disabled:false})
    return options
  }
  const summary=computed(()=>{
    const names=new Set(current.map(site=>site.warehouse))
    const addresses=new Set(current.map(site=>addressKey(site.first.address)))
    let amount=0, siteCount=0
    const entries:Allocation[]=[]
    const items=rows.value.map(row=>{
      const target=row.warehouse ? undefined : destination(row)
      const quantity=Number(row.quantity)
      let placeError='',quantityError=''
      if(!row.warehouse) {
        if(!target) placeError=missingSite(row)
        else {
          const name=siteName(product,target)
          const address=addressKey(target.address)
          // Two new manual addresses can share a unit and provisional display name.
          if(target.site==='其他'?addresses.has(address):names.has(name)) placeError='该地点已在列表中，请直接填写数量'
          names.add(name)
          addresses.add(address)
        }
      }
      if(row.selected) {
        if(row.quantity===undefined || row.quantity==='') quantityError='请输入入库数量'
        else if(!Number.isSafeInteger(quantity)) quantityError='数量过大，请核对后再填写'
        else if(quantity<=0) quantityError='请输入大于 0 的整数'
        if(!placeError) siteCount++
        if(!placeError && !quantityError) {
          amount+=quantity
          entries.push({...(target??{warehouse:row.warehouse}),quantity})
        }
      }
      return {row,target,placeError,quantityError,after:row.selected && !placeError && !quantityError ? row.total+quantity : undefined}
    })
    const overflow=!Number.isSafeInteger(count(product)+amount)
    const complete=!overflow && entries.length===selected.value.length
    return {items,siteCount,amount:overflow?0:amount,entries:complete?entries:[],overflow}
  })
  return {rows,add,existing,selected,summary,options,choosePlace}
}
