<script setup lang="ts">
import {computed, onUnmounted, ref} from 'vue';
import AdminMediaUpload, { type AdminMediaValue } from '@/components/foundation/AdminMediaUpload.vue';
import DecimalInput from '@/components/DecimalInput.vue';
import {channels,types,options,money, type Order} from './data';
const props=defineProps<{plan:number,order:Order}>();
const form=defineModel<{nature:string,method:string,amount:string,at:string,remark:string,proof?:AdminMediaValue}>({required:true});
const extra=ref(false);
const remaining=computed(()=>props.order.outstanding-Number(form.value.amount || 0));
const uploads:string[]=[];
async function preview(file:File){
  const url=URL.createObjectURL(file);
  uploads.push(url);
  return {url,name:file.name};
}
onUnmounted(()=>uploads.forEach(url=>URL.revokeObjectURL(url)));
</script>
<template>
  <div class="payment" :class="'v'+plan">
    <t-form-item label="款项名称" required-mark class="nature">
      <t-select v-if="plan===2 || plan===4" v-model="form.nature" :options="options(types)" placeholder="请选择款项名称"/>
      <t-radio-group v-else v-model="form.nature" :variant="plan===3?'outline':'primary-filled'">
        <t-radio-button v-for="name in types" :key="name" :value="name">{{name}}</t-radio-button>
      </t-radio-group>
    </t-form-item>
    <t-form-item label="金额" required-mark class="amount">
      <div class="amount-editor">
        <DecimalInput v-model="form.amount" :decimal-places="2" plain placeholder="请输入金额" suffix="元" :status="remaining<0?'error':'default'"/>
        <span v-if="remaining<0" class="error">超过待收金额 {{money(order.outstanding)}}</span>
        <span v-else class="balance">本次收款后待收 <b>{{money(remaining)}}</b></span>
      </div>
    </t-form-item>
    <t-form-item label="收退款渠道" required-mark class="method">
      <t-select v-if="plan===2 || plan===4" v-model="form.method" :options="options(channels)" placeholder="请选择收退款渠道"/>
      <t-radio-group v-else v-model="form.method" :variant="plan===3?'outline':'primary-filled'">
        <t-radio-button v-for="name in channels" :key="name" :value="name">{{name}}</t-radio-button>
      </t-radio-group>
    </t-form-item>
    <t-form-item label="实际时间" required-mark class="time">
      <t-date-picker v-model="form.at" enable-time-picker format="YYYY-MM-DD HH:mm:ss" placeholder="请选择日期时间"/>
    </t-form-item>
    <div v-if="plan!==5" class="more">
      <t-link theme="primary" :aria-expanded="extra" @click="extra=!extra">
        {{extra?'收起备注与凭证':'备注与收退款凭证'}} <t-icon :name="extra?'chevron-up':'chevron-down'" />
      </t-link>
      <span v-if="!extra && (form.remark || form.proof)">已填写</span>
    </div>
    <template v-if="extra || plan===5">
      <t-form-item label="备注" class="remark"><t-textarea v-model="form.remark" placeholder="请输入备注" :maxlength="100" :autosize="{minRows:3,maxRows:5}" show-limit-number/></t-form-item>
      <t-form-item label="收退款凭证" class="proof"><AdminMediaUpload v-model="form.proof" title="上传凭证" :upload="preview"/></t-form-item>
    </template>
  </div>
</template>
