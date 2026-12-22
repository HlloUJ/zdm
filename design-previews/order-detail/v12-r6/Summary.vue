<script setup lang="ts">
import {computed} from 'vue'
import {money} from '../v2/sample'
const p=defineProps<{complex:boolean,total:number}>()
const paid=computed(()=>p.complex?20000:0)
</script>
<template>
<section class="facts panel">
  <div class="people info-block">
    <div><span>客户</span><b>{{complex?'刘先生':'林女士'}}</b>　{{complex?'159****0688':'138****5526'}}</div>
    <div><span>收货人</span><b>{{complex?'刘女士':'林女士'}}</b>　{{complex?'186****9132':'138****5526'}}</div>
    <div class="address"><span>收货地址</span>{{complex?'上海市徐汇区漕溪北路 88 号 1202 室':'杭州市西湖区文三路 68 号 2 栋 501 室'}}</div>
  </div>
  <div class="owner info-block">
    <div><span>负责人</span>小乔 <span class="creator">创建人</span>赵云</div>
    <div><span>创建时间</span>2026-12-{{complex?'01':'18'}} 09:33</div>
    <div><span>订单备注</span>{{complex?'送货前一天联系，餐桌需上门安装。':'周末送货，提前电话联系。'}}</div>
  </div>
  <div class="funds">
    <div><span>成交金额</span><b>{{money(total)}}</b></div>
    <div><span>已收</span><b>{{money(paid)}}</b></div>
    <div class="balance"><span>待收</span><b>{{money(total-paid)}}</b></div>
  </div>
</section>
</template>
