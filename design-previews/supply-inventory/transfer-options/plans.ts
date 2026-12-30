import { onBeforeUnmount, ref } from 'vue'
import { allocationList } from './confirm/summary'

export const picker=document.body.dataset.dialog==='picker'
export const heading=picker?'添加调入地点':'确认调拨'
export const checklistPlan={ id:'05', label:'已选清单', width:1476 }
export const layouts=picker ? [
  { id:'01', label:'分组平铺', width:900 },
  { id:'02', label:'分类分栏', width:940 },
  { id:'03', label:'按单位对照', width:820 },
  { id:'04', label:'地址明细', width:1020 },
  checklistPlan,
] : [
  allocationList,
  { id:'02', label:'收发矩阵', width:1008 },
  { id:'03', label:'分仓并排', width:960 },
  { id:'04', label:'数量分布', width:996 },
  { id:'05', label:'合并行明细', width:732 },
]
export const layoutFor=(id:string|null)=>layouts.find(item=>item.id===id) ?? layouts[0]

const plan=ref(layoutFor(new URLSearchParams(location.search).get('plan')))
export function usePlan(){
  function change(event:MessageEvent){
    if(window.parent!==window && event.source===window.parent && event.data?.type==='transfer-layout'){
      plan.value=layoutFor(event.data.id)
    }
  }
  window.addEventListener('message',change)
  onBeforeUnmount(()=>{
    window.removeEventListener('message',change)
    if(window.parent!==window) window.parent.postMessage({type:'transfer-closed'},'*')
  })
  return plan
}
