<script setup lang="ts">
import { computed, nextTick, reactive, ref } from 'vue';
import { Form, FormItem } from 'tdesign-vue-next';
import { adminFeedback } from '@/components/foundation/feedback/adminFeedback';
import { rejectFormSubmission } from '@/utils/submitValidation';
import AddressInput from './AddressInput.vue';
import CheckoutField from './CheckoutField.vue';
import { UserBusinessIcon, FileEditIcon, SearchIcon, UserIcon, LocationIcon, FileCopyIcon, TimeIcon, EditIcon, AddIcon } from 'tdesign-icons-vue-next';
import { buyer,places,compact,findCustomer,previousPurchases,checkoutFields,simpleLayout,alternatives,owner,staffOptions } from './order';
import { chinaRegionOptions, chinaRegionKeys } from '@/utils/chinaRegions';
const props=defineProps<{plan:number}>();
const singleAddress=props.plan>=19;
const phoneLabel=props.plan>=19?'联系电话':'手机号码';
const recipientLabel=props.plan>=19?'姓名':'收货人';
const unifiedAddress=props.plan===18 || singleAddress;
const detailInput=ref<{focus:()=>void}>();
async function focusStreet(value:unknown){
  if(!unifiedAddress || !value)return;
  await nextTick();
  detailInput.value?.focus();
}
const manualCheck=props.plan===10 || checkoutFields;
const responsible=ref(owner);
const remark=ref('');
const customer=reactive({...buyer,name:manualCheck?'':buyer.name});
const other=reactive(props.plan===5?{...places[1]}:{name:'',tel:''});
const same=ref(!manualCheck && props.plan!==5);
const withDetection=props.plan===9 || manualCheck;
// 勾选仅切换展示来源，保留独立填写的收货人。编辑已同步的输入框时转为独立收货。
function recipientField(key:'name'|'tel'){
  return computed({
    get:()=>manualCheck && same.value ? customer[key] : other[key],
    set:(value:string)=>{
      if(manualCheck && same.value){
        Object.assign(other,customer);
        same.value=false;
      }
      other[key]=value;
    }
  });
}
const recipientName=recipientField('name');
const recipientPhone=recipientField('tel');
const receiverFields=[
  {label:recipientLabel,name:'recipientName'},
  {label:'联系电话',name:'recipientPhone'},
] as const;
const receiverOrder=props.plan===14?[receiverFields[1],receiverFields[0]]:receiverFields;
const region=ref(manualCheck?'':withDetection?'440606':places[0].region);
const checkedPhone=ref('');
const canCheck=computed(()=>props.plan>=19 || /^1\d{10}$/.test(customer.tel));
const purchaseCount=computed(()=>checkedPhone.value && checkedPhone.value===customer.tel
  ? previousPurchases(customer.tel) : null);
const detail=ref(manualCheck?'':places[0].detail);
const selected=ref(0);
const history=ref(props.plan===3);
const pasting=ref(props.plan===2);
const sample=buyer.name+'  '+buyer.tel+'  '+places[0].region.replaceAll(' / ','')+places[0].detail;
const pasted=ref(sample);
const warning=ref('');
const match=computed(()=>{
  if(!compact || (manualCheck && checkedPhone.value!==customer.tel)) return undefined;
  return findCustomer(customer.tel,responsible.value);
});
const saved=computed(()=>compact ? !!match.value : customer.tel===buyer.tel && customer.name===buyer.name);
const nameHint=computed(()=>match.value && !match.value.name ? '未在客户管理模块维护姓名' : '请输入姓名');
const checkoutForm=ref();
const data=reactive({responsible, phone:computed(()=>customer.tel), buyerName:computed(()=>customer.name),
  recipientName,recipientPhone,region,detail,
  address:computed(()=>region.value ? region.value+detail.value : '')});
const submitted=ref(false);
const required=(message:string)=>[{required:true,whitespace:true,message,trigger:submitted.value?'change':'submit'}];
const formProps=computed(()=>checkoutFields?{data,labelAlign:simpleLayout || props.plan===17?'left':'top',labelWidth:simpleLayout?'116px':props.plan===17?'92px':undefined,scrollToFirstError:'',rules:{
  responsible:required('请选择订单负责人'),phone:required('请输入'+phoneLabel),buyerName:required('请输入姓名'),
  recipientName:required('请输入'+recipientLabel),recipientPhone:required('请输入联系电话'),
  ...(singleAddress ? {address:[
    ...required('请选择收货地址'),
    {validator:()=>!region.value || !!detail.value.trim(),message:'请输入详细地址',trigger:submitted.value?'change':'submit'},
  ]} : {region:required('请选择收货地址'),detail:required('请输入详细地址')}),
}}:{});
async function validateCheckout(){
  if(!checkoutFields) return true;
  const result=await checkoutForm.value.validate({trigger:'all'});
  submitted.value=true;
  return result===true || rejectFormSubmission(checkoutForm.value);
}
defineExpose({validateCheckout});

function detect(){
  if(checkoutFields && !responsible.value){
    adminFeedback.warning('请选择订单负责人');
    return;
  }
  if(withDetection){
    if(!canCheck.value) return;
    checkedPhone.value=customer.tel;
  }
  if(match.value?.name) customer.name=match.value.name;
}
function choose(i:number){
  const p=places[i];
  selected.value=i;
  same.value=p.tel===customer.tel && p.name===customer.name;
  if(!same.value) Object.assign(other,p);
  region.value=p.region;
  detail.value=p.detail;
}
function invalidateCustomer(){
  const previousMatch=checkedPhone.value ? findCustomer(checkedPhone.value,responsible.value) : undefined;
  checkedPhone.value='';
  if(previousMatch?.name && customer.name===previousMatch.name) customer.name='';
}
function changeResponsible(value:unknown){
  const selected=typeof value==='string'?value:'';
  if(responsible.value===selected) return;
  invalidateCustomer();
  responsible.value=selected;
}
function changePhone(value:string){
  if(manualCheck){
    invalidateCustomer();
    return;
  }
  checkedPhone.value='';
  if(compact){
    customer.name=findCustomer(value)?.name ?? '';
    region.value='';
    detail.value='';
    Object.assign(other,{name:'',tel:''});
    same.value=true;
    return;
  }
  if(value===buyer.tel) customer.name=buyer.name;
  else { history.value=false; Object.assign(other,{name:'',tel:''}); pasted.value=''; customer.name=''; region.value='';detail.value='';same.value=true; }
}
function newPlace(){
  history.value=false; same.value=true;
  region.value='';detail.value='';
}
function recognize(){
  const match=pasted.value.trim().match(/^(.+?)\s*(1\d{10})\s*广东省佛山市(顺德区|南海区)\s*(.+)$/);
  if(!match){warning.value='演示支持姓名、11 位手机号和佛山市顺德区或南海区的完整地址';return;}
  const [,name,tel,district,street]=match;
  same.value=name.trim()===customer.name && tel===customer.tel;
  if(!same.value) Object.assign(other,{name:name.trim(),tel});
  region.value='广东省 / 佛山市 / '+district;
  detail.value=street;
  pasting.value=false;warning.value='';
}
</script>
<template>
  <component :is="checkoutFields ? Form : 'div'" ref="checkoutForm" v-bind="formProps" class="contact" :class="{horizontal:plan===5}">
    <section v-if="checkoutFields" class="checkout-owner" :class="{'section-title':plan===11}">
      <h3 v-if="plan===11"><UserBusinessIcon/></h3>
      <FormItem class="staff-field" :class="{pair:unifiedAddress}" name="responsible" label="订单负责人"
        label-align="left" :label-width="unifiedAddress?'auto':plan===15?136:plan===17?92:116" required-mark>
        <t-select clearable :value="responsible" :options="staffOptions" aria-label="订单负责人"
          placeholder="请选择订单负责人" @change="changeResponsible" />
      </FormItem>
    </section>
    <section class="buyer">
      <div class="section-title">
        <h3><UserIcon v-if="!simpleLayout && (!alternatives || plan===13 || plan===16 || unifiedAddress)"/>下单人</h3>
        <template v-if="withDetection">
          <t-tag v-if="purchaseCount!==null" variant="light" :theme="purchaseCount===0?'success':'primary'" size="small" aria-live="polite">{{purchaseCount===0?'新客':'已购买'+purchaseCount+'次'}}</t-tag>
        </template>
        <t-tag v-else-if="saved" variant="light" theme="success" size="small">老客户</t-tag>
      </div>
      <div class="pair">
        <CheckoutField :label="phoneLabel" name="phone">
          <t-input v-model="customer.tel" :placeholder="'请输入'+phoneLabel" @change="changePhone" @enter="!manualCheck && detect()">
            <template v-if="compact" #suffix-icon>
              <t-button variant="text" theme="primary" size="small" shape="square" class="detect"
                :disabled="withDetection && !canCheck && (!checkoutFields || !!responsible)"
                :title="withDetection?'检测客户及购买次数':'检测订单负责人名下的客户'"
                :aria-label="withDetection?'检测客户及购买次数':'检测订单负责人名下的客户'" @click.prevent="detect">
                <template #icon><SearchIcon /></template>
              </t-button>
            </template>
          </t-input>
        </CheckoutField>
        <CheckoutField label="姓名" name="buyerName"><t-input v-model="customer.name" @change="history=false" :placeholder="nameHint" /></CheckoutField>
      </div>
    </section>
    <section class="shipping">
      <div class="section-title">
        <h3><LocationIcon v-if="!simpleLayout && (!alternatives || plan===13 || plan===16 || unifiedAddress)"/>收货信息</h3>
        <t-checkbox v-if="!history" v-model="same" class="same">同下单人</t-checkbox>
        <div v-if="!compact" class="utilities">
          <t-link v-if="saved && !history" theme="primary" class="history" @click="choose(selected);history=true;pasting=false"><TimeIcon/>历史地址</t-link>
          <t-link v-if="history" theme="primary" @click="newPlace"><AddIcon/>新增地址</t-link>
          <t-link v-if="!history" theme="primary" class="paste" @click="pasting=!pasting"><FileCopyIcon/>{{pasting?'收起识别':'粘贴识别'}}</t-link>
        </div>
      </div>
      <div v-if="history" class="places">
        <div v-for="(place,index) in places" :key="place.detail" class="place" :class="{chosen:index===selected}" @click="choose(index)">
          <t-radio :checked="index===selected" :value="index" @change="choose(index)">{{place.name}}　{{place.tel}}</t-radio>
          <t-link theme="primary" @click.stop="choose(index); history=false"><EditIcon/>编辑</t-link>
          <p>{{place.region.replaceAll(' / ','')}}{{place.detail}}</p>
        </div>
      </div>
      <template v-else>
        <div v-if="pasting" class="paste-box">
          <t-textarea v-model="pasted" :autosize="{minRows:2,maxRows:3}" placeholder="粘贴收货人、联系电话和收货地址"/>
          <div><span>{{warning || '识别后请核对下方收货信息'}}</span><t-button size="small" variant="outline" theme="primary" class="recognize" @click="recognize">识别并填入</t-button></div>
        </div>
        <div v-if="manualCheck || !same" class="pair receiver">
          <CheckoutField v-for="field in receiverOrder" :key="field.name" v-bind="field">
            <t-input v-model="data[field.name]" :placeholder="'请输入'+field.label" />
          </CheckoutField>
        </div>
        <div v-else class="synced"><span>收货人</span><b>{{ customer.name || '待填写' }}</b><span>联系电话</span><b>{{ customer.tel || '待填写' }}</b></div>
        <div v-if="singleAddress" class="fields">
          <CheckoutField label="收货地址" name="address">
            <AddressInput :split="plan===20" :adaptive="plan===21" v-model:region="region" v-model:detail="detail" />
          </CheckoutField>
        </div>
        <div v-else class="fields" :class="{'address-group':unifiedAddress}"
          v-bind="unifiedAddress?{role:'group','aria-label':'收货地址'}:{}">
          <CheckoutField v-if="withDetection" label="收货地址" name="region">
            <t-cascader v-model="region" :options="chinaRegionOptions" :keys="chinaRegionKeys"
              clearable filterable placeholder="请选择省 / 市 / 区"
              :borderless="unifiedAddress" @change="focusStreet" />
          </CheckoutField>
          <label v-else>{{compact?'收货地址':'所在地区'}}<t-select v-model="region" :options="places.map(p=>({label:p.region,value:p.region}))" placeholder="请选择省 / 市 / 区" /></label>
          <CheckoutField label="详细地址" name="detail">
            <t-input ref="detailInput" v-model="detail" aria-label="详细地址" :borderless="unifiedAddress"
              placeholder="请输入街道、小区和门牌号" />
          </CheckoutField>
        </div>
      </template>
    </section>
    <section v-if="checkoutFields" class="checkout-remark">
      <div v-if="plan===11" class="section-title"><h3><FileEditIcon/>订单备注</h3></div>
      <component :is="plan===11 ? 'div' : FormItem"
        v-bind="plan===11 ? {} : {label:'订单备注', ...(plan===15?{labelAlign:'left',labelWidth:136}:{})}">
        <t-textarea v-model="remark" aria-label="订单备注" placeholder="请输入备注" :maxlength="200" :autosize="alternatives?{minRows:plan===17?4:2,maxRows:4}:{}" />
      </component>
    </section>
  </component>
</template>
