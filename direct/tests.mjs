import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import vm from 'node:vm'
import {createServer} from './server.mjs'
const get = name => fs.readFileSync(new URL(name,import.meta.url),'utf8')
const data = get('catalog.js')
const code = get('direct.js')
const source=code.slice(0,code.indexOf(' const $=q=>document'))
const core=vm.runInNewContext(data+'\n'+source+'\n;({catalog,filterRows,priceBand,samples,key,activeTrims,instantBody,quoteAmount,normalizeRow})',{URL,URLSearchParams})
const {catalog,filterRows,priceBand,samples,key,activeTrims,instantBody,quoteAmount,normalizeRow}=core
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
test('demo has no production identity or contact handoff',()=>{
 const html=get('index.html')
 assert.match(html,/<title>DEMO/)
 assert.doesNotMatch(html+code+data,/RE:CAR|리카|tel:|open\.kakao|\/inquiry\/|inquiry-campaign|<form/i)
 assert.ok(!html.includes('id="side"'))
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

// UI state test without a browser. Inject a small event target and synthetic API responses.
test('catalog interactions and stale quote protection',async()=>{
 const elements={},events={},requests=[]
 const el=s=>elements[s]??={dataset:{},innerHTML:'',textContent:'',value:'',scrollTop:0,scrollIntoView(){},selectedOptions:[{textContent:'추천순'}],setAttribute(k,v){this[k]=v},querySelectorAll(){return []},querySelector(){return null},addEventListener(k,f){events[s+k]=f},showModal(){this.open=true},close(){this.open=false;events[s+'close']?.()}}
 const doc={querySelector:el,querySelectorAll:()=>[],addEventListener(k,f){events[k]=f}}
 const car={...v,default_vehicle_trim_id:'test-trim'}
 const trim={id:'test-trim',name:'프레스티지',colors:[{id:'blue',name:'블루',type:'exterior'}],options:[{id:'comfort',name:'컴포트'}]}
 const fetch=async(url,opts)=>{
  if(url.endsWith('quotes/instant'))return new Promise(resolve=>requests.push({body:JSON.parse(opts.body),resolve}))
  if(url.includes('/vehicles/test-car?'))return Response.json({...car,trims:[trim]})
  return Response.json({items:[car],page:1,total:1,pages:1})
 }
 const ctx=vm.createContext({URL,URLSearchParams,fetch,location:{protocol:'http:',search:''},document:doc,window:{addEventListener(){}},setTimeout,clearTimeout,AbortController})
 const run=s=>vm.runInContext(s,ctx)
 const click=dataset=>events.click({target:{closest:()=>({dataset})}})
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
 run(data+'\n'+code)
 await delay(10)
 await click({slide:'1'})
 assert.match(el('#banner').innerHTML,/GV70/)
 await click({k:'brand',value:'기아'})
 await click({pick:'0'})
 await click({act:'compare'})
 assert.equal(run('compared.size'),1)
 assert.match(el('#panel').innerHTML,/512,340/)
 await click({drop:'0'})
 assert.equal(run('compared.size'),0)
 assert.equal(el('#sheet').open,false)
 assert.match(el('#grid').innerHTML,/쏘렌토/)
 await click({open:'0'})
 await click({opt:'0'})
 await click({side:'exterior',n:'0'})
 for(const [term,n] of [['term','48'],['km','20000'],['prepayment','10']])await click({term,n})
 await delay(360)
 assert.equal(requests.length,1)
 assert.equal(requests[0].body.selection.selected_option_ids[0],'comfort')
 assert.equal(requests[0].body.selection.exterior_color_id,'blue')
 requests[0].resolve(Response.json({data:verified}))
 await delay(10)
 assert.match(el('#quote').innerHTML,/478,100/)
 await click({term:'term',n:'36'})
 assert.doesNotMatch(el('#quote').innerHTML,/478,100/)
 await delay(360)
 await click({term:'term',n:'60'})
 requests[1].resolve(Response.json({data:verified}))
 await delay(10)
 assert.doesNotMatch(el('#quote').innerHTML,/478,100/)
 await click({act:'ask'})
 assert.match(el('#askBody').innerHTML,/60개월/)
 assert.doesNotMatch(el('#askBody').innerHTML,/href|478,100/)
 await click({act:'back'});await click({act:'dismiss'})
})
