import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import vm from 'node:vm'
import {createServer} from './server.mjs'
const get = name => fs.readFileSync(new URL(name,import.meta.url),'utf8')
const data = get('catalog.js')
const code = get('direct.js')
const source=code.slice(0,code.indexOf(' const $=q=>document'))
const core=vm.runInNewContext(data+'\n'+source+'\n;({catalog,filterRows,priceBand,samples,key,activeTrims,instantBody,quoteAmount,rentalLink,normalizeRow})',{URL,URLSearchParams})
const {catalog,filterRows,priceBand,samples,key,activeTrims,instantBody,quoteAmount,rentalLink,normalizeRow}=core
const v={id:'test-car',brand:'Kia',model_name:'쏘렌토',segment:'SUV',fuel:'HYBRID',displayed_product_type:'RENTAL',monthly_payment_product_type:'RENTAL',available_product_types:['RENTAL'],representative_monthly_price:512340,monthly_payment:9999999}
const row=normalizeRow(v,'RENTAL')
const c={term:48,km:20000,prepayment:10,trim:{id:'test-trim'},options:[{id:'comfort'}],exterior:{id:'blue'}}
const body=instantBody(row,c)
const verified={vehicle_id:v.id,vehicle_trim_id:'test-trim',selection_contract_version:'selection_v1',selection_fingerprint:'abc',normalized_selection:body.selection,product_type:'RENTAL',monthly_payment:478100,condition_verified_monthly_payment:478100,term:48,mileage_limit:20000,prepayment_pct:10,guarantee:0,price_provenance:{processed_product_type:'RENTAL',version:'price_provenance_v1',quote_kind:'ESTIMATE',request_conditions_verified:true,sales_ai_eligible:true,unsupported_reasons:[],market_price:{product_type:'RENTAL',vehicle_match:'EXACT',match_status:'EXACT',unknown_reasons:[],applied_conditions:{term_months:48,annual_km:20000,prepayment_pct:10},condition_match:{term_months:'EXACT',annual_km:'EXACT',prepayment_pct:'EXACT'}}}}
test('sample data and filters',()=>{
 assert.equal(samples.length,136)
 assert.equal(new Set(samples.map(key)).size,136)
 assert.equal(samples.filter(x=>x.product==='LEASE').length,54)
 assert.equal(filterRows(samples,{q:'모델 Y',brand:'테슬라',fuel:'전기·수소'}).length,2)
 assert.equal(filterRows(samples,{q:'아반떼',brand:'기아'}).length,0)
 assert.equal(filterRows(samples,{q:'sOmEtHiNg'}).length,0)
 const rows=filterRows(samples,{cat:'SUV',fuel:'하이브리드',brand:'기아',sort:'low'})
 assert.ok(rows.length>2)
 assert.ok(rows.every((x,i)=>!i||x.price>=rows[i-1].price))
 assert.equal(filterRows(samples,{saved:true},new Set([key(samples[6])]))[0],samples[6])
 for(const [price,label] of [[null,''],[499999,'50만 원 미만'],[500000,'50~70만 원'],[700000,'70~100만 원'],[1000000,'100만 원 이상']])assert.equal(priceBand(price),label)
})
test('catalog pages, duplicate and incomplete rejection',async()=>{
 const page=(n,item)=>({total:2,pages:2,page:n,items:[item]})
 let calls=0
 const result=await catalog('RENTAL',async path=>{assert.match(path,/product_type=RENTAL/);return {data:page(++calls,{...v,id:'v-'+calls})}})
 assert.equal(result.length,2)
 await assert.rejects(catalog('RENTAL',async path=>page(path.includes('page=1')?1:2,v)))
 await assert.rejects(catalog('RENTAL',async()=>({...page(1,v),pages:1})))
 assert.equal((await catalog('LEASE',async()=>({page:1,total:1,pages:1,items:[v]}))).length,0)
})
test('do not price rows by raw or cross-product payments',()=>{
 assert.equal(row.price,512340)
 assert.equal(normalizeRow({...v,representative_monthly_price:null},'RENTAL').price,null)
 assert.equal(normalizeRow(v,'LEASE').price,null)
 assert.equal(normalizeRow({...v,monthly_payment_product_type:'LEASE'},'RENTAL').price,null)
})
test('allow available trims in active hierarchy only',()=>{
 const detail={id:v.id,trims:[{id:'a',name:'one'},{id:'b',name:'two'},{id:'c',name:'three',is_available:false}],trim_selection:{mode:'GROUPED',groups:[{grades:[{vehicle_trim_id:'a',is_active:false},{vehicle_trim_id:'b',is_active:true},{vehicle_trim_id:'c',is_active:true}]}]}}
 assert.equal(activeTrims(detail).length,1)
 assert.equal(activeTrims(detail)[0].id,'b')
})
test('selection and price provenance',()=>{
 assert.equal(body.selection.exterior_color_id,'blue')
 assert.equal(body.selection.selected_option_ids[0],'comfort')
 assert.equal(quoteAmount({data:verified},body).price,478100)
 for(const bad of [{term:60},{product_type:'LEASE'},{vehicle_id:'v'},{vehicle_trim_id:'v'},{guarantee:10},{prepayment_pct:0},{mileage_limit:10000},{monthly_payment:0},{price_provenance:null},{condition_verified_monthly_payment:1},{normalized_selection:{...body.selection,selected_option_ids:[]}},{normalized_selection:{...body.selection,exterior_color_id:'other'}}]) assert.equal(quoteAmount({...verified,...bad},body),null)
})
test('only known inquiry and attribution parameters transfer',()=>{
 const url=new URL(rentalLink(row,c,'?utm_source=test&phone=010&ref=RC-TEST12'))
 assert.equal(url.hostname,'recarplan.com')
 assert.equal(url.pathname,'/inquiry/steps.html')
 for(const [k,value] of Object.entries({brand:'기아',model:'쏘렌토',term:'48',mileage:'20000',prepayment:'10',deposit:'0',product:'RENTAL',utm_source:'test',ref:'RC-TEST12',phone:null}))assert.equal(url.searchParams.get(k),value)
})
test('local server limits routes and forwards only quote fields',async()=>{
 const calls=[]
 const server=createServer(async(url,opts)=>{calls.push({url,opts});return Response.json({data:verified})})
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
 const base='http://127.0.0.1:'+server.address().port
 try{
  assert.equal((await fetch(base+'/')).status,200)
  assert.ok((await (await fetch(base+'/direct.js')).text()).includes('const API_BASE="/api/v1/"'))
  assert.equal((await fetch(base+'/api/v1/vehicles/?page=1&product_type=RENTAL')).status,200)
  assert.equal((await fetch(base+'/api/v1/support/quote-inquiries',{method:'POST'})).status,404)
  assert.equal((await fetch(base+'/api/v1/vehicles/foo?contact=test')).status,400)
  assert.equal((await fetch(base+'/api/v1/quotes/instant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,extra:'discard'})})).status,200)
  assert.equal(calls.length,2)
  assert.equal(calls[1].url,'https://api.recarplan.com/api/v1/quotes/instant')
  assert.equal(JSON.parse(calls[1].opts.body).extra,undefined)
 }finally{server.close()}
})
