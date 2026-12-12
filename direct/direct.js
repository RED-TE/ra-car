const API_BASE="https://api.recarplan.com/api/v1/"
async function request(path,body,outerSignal){
 const ctrl=new AbortController(),abort=()=>ctrl.abort()
 const timer=setTimeout(abort,9000)
 outerSignal?.addEventListener('abort',abort,{once:true})
 try{
  const result=await fetch(API_BASE+path,{
    method:body?'POST':'GET',signal:ctrl.signal,credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',
    headers:body?{'Content-Type':'application/json',Accept:'application/json'}:{Accept:'application/json'},
    body:body?JSON.stringify(body):undefined
  })
  if(!result.ok)throw Error('HTTP '+result.status)
  return await result.json()
 }finally{clearTimeout(timer);outerSignal?.removeEventListener('abort',abort)}
}
const BRANDS=['현대','기아','제네시스','KGM','쉐보레','르노','테슬라','벤츠','BMW','아우디','볼보','렉서스','미니','포르쉐','폴스타','랜드로버']
const brandNames={hyundai:'현대',kia:'기아',genesis:'제네시스',kgm:'KGM',chevrolet:'쉐보레',renault:'르노',르노코리아:'르노',mercedesbenz:'벤츠',mercedes:'벤츠',benz:'벤츠',bmw:'BMW',tesla:'테슬라',volvo:'볼보',audi:'아우디',lexus:'렉서스',mini:'미니',porsche:'포르쉐',landrover:'랜드로버',polestar:'폴스타'}
const norm=v=>String(v??'').toLowerCase().replace(/[\s·.:\-_/()]/g,'').replace(/모델/g,'model').replace(/하이브리드|hybrid/g,'hev')
const brand=v=>brandNames[norm(v)]||String(v||'').trim()
const safe=v=>String(v??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const money=n=>n.toLocaleString('ko-KR')+'원'
const amount=n=>Number.isSafeInteger(n)&&n>0?n:null
const displayName=v=>v.name.replace(/^디 올 뉴 /,'').replace(/^더 뉴 /,'')
const title=v=>v.name.startsWith(v.brand)?v.name:v.brand+' '+v.name
const key=v=>[v.product,v.brand,norm(v.name),v.fuel].join('|')
const imagesBase='https://raw.githubusercontent.com/RED-TE/ra-car/a452c280a83d85827b5308574e65a330202cf747/'
const labels={RENTAL:'장기렌트',LEASE:'자동차 리스'}
const bands=['50만 원 미만','50~70만 원','70~100만 원','100만 원 이상']
const fuelOf=(v,name)=>{
  const f=String(v||'').toUpperCase()
  if(/HEV|하이브리드|HYBRID/i.test(f+name))return '하이브리드'
  if(/전기|ELECTRIC|BEV|^EV$|수소/.test(f)||/전기|아이오닉|^EV\d|모델 [3Y]|Model [3Y]/i.test(name))return '전기·수소'
  if(/DIESEL|디젤|경유/.test(f))return '디젤'
  if(/LPG|엘피지/.test(f))return 'LPG'
  if(/GASOLINE|가솔린|휘발유|PETROL/.test(f))return '가솔린'
  return String(v||'').trim()
}
function typeOf(row){
 const cat=[row.segment,...(row.categories||[]).map(c=>c?.key||'')].join(' ')
 if(/카니발|스타리아|PV5/.test(row.model_name)||/화물|승합|MPV|VAN|TRUCK/i.test(cat))return '승합·RV'
 if(/경차|모닝|레이(?:\s|$)|캐스퍼/.test(row.model_name)||/경차|LIGHT_CAR/i.test(cat))return '경차'
 if(/suv|cuv|스포츠유틸리티/i.test(cat))return 'SUV'
 if(/sedan|세단|saloon|승용/i.test(cat))return '세단'
 return '기타'
}
function photoURL(src){
 if(typeof src!=='string'||!src.trim())return ''
 try{const u=new URL(src,'https://api.recarplan.com');return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}
}
const samples=CATALOG.map(([index,brand,name,cat,fuel,product,price,pic,path,backup])=>({id:'sample-'+index,brand,name,cat,fuel:fuel==='전기'?'전기·수소':fuel,product,price,pic,path,backup,sample:true}))
function normalizeRow(row,product){
 const name=row.model_name.trim(),make=brand(row.brand),match=samples.find(v=>make===v.brand&&norm(displayName(v))===norm(displayName({name})))
 const price=row.displayed_product_type===product&&row.monthly_payment_product_type===product?amount(row.representative_monthly_price):null
 return {id:row.id,brand:make,name,cat:typeOf(row)==='기타'&&match?match.cat:typeOf(row),fuel:fuelOf(row.fuel,name),product,price,src:photoURL(row.image_url)||photoURL(row.thumbnail_url),pic:match?.pic,path:match?.path,backup:match?.backup,defaultTrim:row.default_vehicle_trim_id||'',tag:row.display_badge||''}
}
async function catalog(product,request){
 const data=[],seen=new Set()
 let total,pages
 for(let page=1;page<=(pages??1);page++){
   const r=await request('vehicles/?page='+page+'&size=100&sort=display_order&product_type='+product+'&term=60&deposit_pct=0&guarantee_pct=0&mileage_limit=10000')
   const s=r?.data?.items?r.data:r
   if(!Array.isArray(s?.items)||s.page!==page||!Number.isInteger(s.pages)||s.pages<0||s.pages>20||!Number.isInteger(s.total)||s.total<0||s.total>2000||s.items.length>100||(page>1&&(pages!==s.pages||total!==s.total)))throw Error('목록 형식 오류')
   total=s.total;pages=s.pages
   for(const v of s.items){
     if(typeof v?.id!=='string'||!v.id.trim()||seen.has(v.id)||typeof v.brand!=='string'||!v.brand.trim()||typeof v.model_name!=='string'||!v.model_name.trim()||!Array.isArray(v.available_product_types))throw Error('목록 변경')
     seen.add(v.id)
     if(v.is_published!==false&&v.available_product_types.includes(product))data.push(normalizeRow(v,product))
   }
 }
 if(seen.size!==total)throw Error('목록 일부 누락')
 return data
}
const priceBand=price=>!amount(price)?'':bands[price<5e5?0:price<7e5?1:price<1e6?2:3]
function filterRows(rows,state,saved){
 let q=norm(state.q),result=rows.filter(v=>
   (!state.saved||saved.has(key(v)))&&(!state.brand||state.brand===v.brand)&&
   (!state.cat||state.cat===v.cat)&&(!state.fuel||state.fuel===v.fuel)&&(!state.band||state.band===priceBand(v.price))&&
   (!q||norm([v.brand,v.name,v.fuel,v.cat,...Object.keys(brandNames).filter(k=>brandNames[k]===v.brand)].join(' ')).includes(q)))
 if(state.sort==='low'||state.sort==='high')result.sort((a,b)=>!a.price?(!b.price?0:1):!b.price?-1:(a.price-b.price)*(state.sort==='low'?1:-1))
 if(state.sort==='name')result.sort((a,b)=>a.name.localeCompare(b.name,'ko'))
 return result
}
function activeTrims(detail){
 const valid=(detail.trims||[]).filter(t=>t?.id&&t.is_available!==false&&(!t.vehicle_id||t.vehicle_id===detail.id)&&(t.name||t.display_name))
 const h=detail.trim_selection
 if(!h)return valid
 const leaves=h.mode==='GROUPED'?(h.groups||[]).flatMap(g=>g.grades||[]):h.mode==='FLAT'?h.flat_grades||[]:[]
 const ids=new Set(leaves.filter(v=>v.is_active===true).map(v=>v.vehicle_trim_id))
 return valid.filter(t=>ids.has(t.id))
}
function instantBody(v,c){
 const selection={vehicle_trim_id:c.trim.id,selected_option_ids:c.options.map(o=>o.id)}
 for(const side of ['exterior','interior'])if(c[side])selection[side+'_color_id']=c[side].id
 return {vehicle_id:v.id,selection_contract_version:'selection_v1',selection,product_type:v.product,term:c.term,prepayment_pct:c.prepayment,guarantee:0,guarantee_pct:0,mileage_limit:c.km}
}
function quoteAmount(response,body){
 const r=response?.data||response,sel=body.selection,n=r?.normalized_selection,p=r?.price_provenance,estimate=r?.selection_terms_estimate
 if(!amount(r?.monthly_payment)||r.monthly_payment>10000000||r.vehicle_id!==body.vehicle_id||r.vehicle_trim_id!==sel.vehicle_trim_id||r.selection_contract_version!=='selection_v1'||!r.selection_fingerprint||r.term!==body.term||r.prepayment_pct!==body.prepayment_pct||r.mileage_limit!==body.mileage_limit||(r.guarantee_pct??0)!==0||r.guarantee!==0||r.product_type&&r.product_type!==body.product_type)return null
 if(n?.vehicle_trim_id!==sel.vehicle_trim_id||n.inventory_item_id!=null||!Array.isArray(n.selected_option_ids)||JSON.stringify([...n.selected_option_ids].sort())!==JSON.stringify([...sel.selected_option_ids].sort()))return null
 for(const side of ['exterior_color_id','interior_color_id'])if((n[side]??null)!==(sel[side]??null))return null
 if(p?.processed_product_type!==body.product_type||p.quote_kind!=='ESTIMATE'||p.version!=='price_provenance_v1')return null
 const market=p.market_price,a=market?.applied_conditions
 if(market?.product_type!==body.product_type||!['EXACT','NORMALIZED_EXACT'].includes(market.vehicle_match)||a?.term_months!==body.term||a.annual_km!==body.mileage_limit||a.prepayment_pct!==body.prepayment_pct||!['term_months','annual_km','prepayment_pct'].every(k=>market.condition_match?.[k]==='EXACT'))return null
 const exact=p.request_conditions_verified===true&&p.sales_ai_eligible===true&&p.unsupported_reasons?.length===0&&market.match_status==='EXACT'&&market.unknown_reasons?.length===0&&(!Object.hasOwn(r,'condition_verified_monthly_payment')||r.condition_verified_monthly_payment===r.monthly_payment)
 const scoped=estimate?.verified===true&&estimate.version==='selection_terms_estimate_v1'&&estimate.quote_kind==='ESTIMATE'&&estimate.product_type===body.product_type&&estimate.monthly_payment===r.monthly_payment&&estimate.selection_fingerprint===r.selection_fingerprint&&estimate.source_revision===market.source_revision&&estimate.unverified_conditions?.length===1&&estimate.unverified_conditions[0]==='guarantee'&&market.unknown_reasons?.length===1&&market.unknown_reasons[0]==='SOURCE_GUARANTEE_UNRECORDED'&&['vehicle','trim','options','colors','term','annual_km','prepayment_pct'].every(k=>estimate.verification_scope?.includes(k))
 return exact||scoped?{price:r.monthly_payment,scoped:!exact}:null
}
function rentalLink(v,c,search){
 const target=new URL('https://recarplan.com/inquiry/'+(v?'steps.html':''))
 const params=new URLSearchParams(search)
 for(const [k,val] of params){
   if(params.getAll(k).length===1&&val.length<=2048&&(/^(utm_[a-z_]+|gclid|fbclid|msclkid|n_[a-z_]+|NaPm)$/.test(k)||k==='ref'&&/^RC-[A-Z0-9]{4,16}$/i.test(val)))target.searchParams.set(k,val)
 }
 if(v&&v.product==='RENTAL')for(const [k,value] of Object.entries({brand:v.brand,model:v.name,product:'RENTAL',term:c.term,mileage:c.km,prepayment:c.prepayment,deposit:0}))target.searchParams.set(k,value)
 return target.href
}
 const $=q=>document.querySelector(q),$$=q=>Array.from(document.querySelectorAll(q))
 const dialog=$('#sheet'),panel=$('#panel'),contact=$('#contact'),search=$('#search')
 const icons={
 heart:'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z',
 menu:'M3 5h18M3 12h18M3 19h18',search:'M16.5 16.5 21 21M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 chat:'M21 11.5a8.8 8.8 0 0 1-9 8.5c-1.6 0-3-.3-4.3-.9L3 21l1.4-4.6A8.1 8.1 0 0 1 3 11.5a9 8.5 0 0 1 18 0ZM8 11.5h.1M12 11.5h.1M16 11.5h.1',
 headset:'M3 14v-3a9 9 0 1 1 18 0v6a5 5 0 0 1-5 5h-4M3 12h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM21 12h-3a2 2 0 0 0-2 2v3a2 2 0 0 0 2 2h2',
 close:'M6 6l12 12M6 18 18 6',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
 sliders:'M4 6h8m4 0h4M4 18h4m4 0h8M16 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 sort:'M3 6h14M3 12h10M3 18h6M18 11v9m-3-3 3 3 3-3',grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 bolt:'M14 2 4 14h7l-1 8 10-12h-7z',leaf:'M20 3c-6 4-17-1-17 10a8 8 0 0 0 8 8c10 0 10-11 9-18ZM3 21 15 10',
 phone:'M22 16.9v3a2 2 0 0 1-2.18 2A20 20 0 0 1 2.1 4.18 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.72l.8 3A2 2 0 0 1 9.4 9L8 10.5a16 16 0 0 0 5.5 5.5l1.5-1.4a2 2 0 0 1 2.3-.5l3 .8a2 2 0 0 1 1.7 2Z',
 car:'M3 11l2.5-6h13l2.5 6v8h-3v-2H6v2H3zM3 11h18M6 14h2m8 0h2'
 }
 const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
 const storageKey='recar-direct-saved-1'
 let saved=new Set()
 try{let ids=JSON.parse(localStorage.getItem(storageKey)||'[]');if(Array.isArray(ids))saved=new Set(ids.filter(id=>typeof id==='string'))}catch{}
 const blank={q:'',brand:'',band:'',cat:'',fuel:'',sort:'rank',saved:false,limit:12}
 let state={...blank,product:'RENTAL'},rows=[],dataState='pending',sequence=0,edit=null,active=null,slide=0,toastTimer=0
 const productCache=new Map(),keys=['brand','band','cat','fuel']
 const attr=(test)=>`aria-pressed="${!!test}"`
 const logo=b=>IMAGES[b]?`<img class="logo ${['제네시스','볼보','기아'].includes(b)?'wide':['테슬라','BMW','벤츠'].includes(b)?'round':''}" src="${IMAGES[b]}" alt="${safe(b)}">`:`<b>${safe(b)}</b>`
 function img(v,override=''){
  const sources=[photoURL(override),v.src,IMAGES[v.pic],v.path?imagesBase+encodeURI(v.path):'',v.backup].filter(Boolean)
  if(!sources.length)return '<span class="muted">사진 준비 중</span>'
  return `<img class="car" src="${safe(sources[0])}" alt="${safe(title(v))}" data-alt-src="${safe(JSON.stringify(sources.slice(1)))}">`
 }
 const gift=[
  ['전기차 장기렌트','테슬라 Model Y','Model Y','tesla','73'],
  ['가족을 위한 넉넉한 공간','카니발 하이브리드','카니발','family-suv','31'],
  ['수입차 리스','BMW 5 Series','5 Series','bmw','72']
 ]
 function banner(){
  const s=gift[slide]
  $('#banner').innerHTML=`<button data-act="promo" aria-label="${s[1]} 견적 보기"><img class="hero-img" src="${IMAGES["hero"+slide]||imagesBase+"assets/hero-"+s[3]+".png"}" alt="" data-cut="${s[4]}"><span class="hero-text"><small>${s[0]}</small><strong>${s[1]}</strong></span><span class="hero-foot">견적 보기</span></button>`
  $('#pagination').innerHTML=gift.map((s,i)=>`<button aria-label="${s[1]} 배너" data-slide="${i}" ${attr(i===slide)}><span></span></button>`).join('')
 }
 function activeRows(){
   if(!state.saved)return rows
   const items=rows.slice()
   for(const [p,o] of productCache)if(p!==state.product)items.push(...o.rows)
   return items
 }
 function filters(st){
  const available=activeRows().filter(v=>!st.saved||saved.has(key(v)))
  const names=[...new Set(available.map(v=>v.brand))].sort((a,b)=>(BRANDS.indexOf(a)+1||99)-(BRANDS.indexOf(b)+1||99))
  const control=(k,v,html)=>`<button data-k="${k}" data-value="${safe(v)}" ${attr(st[k]===v)}>${html}</button>`
  const group=(k,name,values)=>`<section><h3>${name}</h3><div class="choices">${['',...values].map(v=>control(k,v,safe(v||'전체'))).join('')}</div></section>`
  const distinct=k=>[...new Set(available.map(v=>v[k]).filter(Boolean))]
  return `<div class="filters"><section><div class="ft"><h3>제조사</h3><button data-act="reset">${icon('reset')}초기화</button></div><div class="brands">${control('brand','',icon('grid')+'전체')}${names.map(b=>control('brand',b,logo(b)+(IMAGES[b]?'<span>'+safe(b)+'</span>':''))).join('')}</div></section>`+
  group('band','월 납입금',bands)+group('cat','차량 종류',distinct('cat'))+group('fuel','연료',distinct('fuel'))+'</div>'
 }
 function filterSheet(){
   panel.innerHTML=filters(edit)+`<div class="stickyApply"><button class="primary" data-act="apply">${filterRows(activeRows(),edit,saved).length}개 차량 보기</button></div>`
 }
 function card(v){
  const electric=v.fuel==='전기·수소',hybrid=v.fuel==='하이브리드'
  const badges=[hybrid?`<span class="badge green">${icon('leaf')}하이브리드</span>`:electric?`<span class="badge electric">${icon('bolt')}${/수소|넥쏘/.test(v.name)?'수소차':'전기차'}</span>`:v.fuel?`<span class="badge">${safe(v.fuel)}</span>`:'']
  if(v.cat!=='기타')badges.push(`<span class="badge">${safe(v.cat)}</span>`)
  if(state.saved)badges.push(`<span class="badge">${labels[v.product]}</span>`)
  const index=activeRows().indexOf(v)
  return `<article><button class="card" data-open="${index}" aria-label="${safe(title(v))} ${labels[v.product]} 견적 보기"><span class="photo">${logo(v.brand)}${img(v)}</span>
  <span class="carName">${safe(displayName(v))}</span>
  <span class="meta">${v.price?'60개월 · 연 10,000km':'희망 조건 선택'}</span>
  <span class="money">${v.price?`<small>월</small> ${money(v.price)}${v.sample?'<span class="sample">예시</span>':''}`:'견적 확인'}</span>
  <span class="markers">${badges.join('')}</span></button>
  <button class="like" data-like="${index}" aria-label="${safe(title(v))} 찜" ${attr(saved.has(key(v)))}>${icon('heart')}</button></article>`
 }
 function render(){
  const matches=filterRows(activeRows(),state,saved),busy=dataState==='pending',chosen=keys.filter(k=>state[k])
  $('nav').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.product===state.product&&!state.saved))
  $('#rail').innerHTML=filters(state)
  $('#hearts').setAttribute('aria-pressed',state.saved)
  $('#hearts b').hidden=!saved.size
  $('#hearts b').textContent=saved.size
  $('#openFilters b').textContent=chosen.length
  $('#openFilters b').hidden=!chosen.length
  $('#sort').value=state.sort
  $('#sortLabel').textContent=$('#sort').selectedOptions[0].textContent
  if(search.value!==state.q)search.value=state.q
  $('.search button').hidden=!state.q
  $('#chosen').innerHTML=chosen.map(k=>`<button class="pill" data-k="${k}" data-value="">${safe(state[k])}${icon('close')}</button>`).join('')+(state.saved?`<button class="pill" data-act="saved">찜한 차량${icon('close')}</button>`:'')
  $('#count').innerHTML=busy?'차량 조회 중':`${state.saved?'찜한 차량':state.q||chosen.length?'검색 결과':'전체 차량'} <b>${matches.length}</b>`
  $('#context').innerHTML=busy?'':(dataState==='example'?'예시 가격 · 최신 목록 확인 중':dataState==='offline'&&!state.saved?'저장된 예시 가격 · 2026년 5월<button data-act="retry">다시 조회</button>':state.saved?'': '60개월 · 연 1만 km · 선납금 0%')
  $('#grid').innerHTML=busy?'<div class="visuallyLoading"><div class="photo"></div><span></span><span></span></div>'.repeat(8):matches.length?matches.slice(0,state.limit).map(card).join(''):`<div class="empty">${icon(state.saved?'heart':'search')}<h3>${state.saved&&!saved.size?'찜한 차량이 없습니다':'조건에 맞는 차량이 없습니다'}</h3><p class="muted">${state.saved&&!saved.size?'마음에 드는 차량의 하트를 눌러보세요.':'검색어나 필터를 변경해 보세요.'}</p><button class="outline" data-act="reset">전체 차량 보기</button></div>`
  $('#more').hidden=busy||state.limit>=matches.length
  $('#more').innerHTML=`차량 더 보기 ${Math.min(matches.length,state.limit)} / ${matches.length} ${icon('down')}`
  $('#notice').textContent=busy?'':(dataState==='offline'||matches.some(v=>v.sample)?'예시는 리카의 2026년 5월 자료입니다. 현재 계약 가능한 견적은 상담에서 확인해 주세요. ':'')+'목록은 60개월, 연 1만 km, 선납금 0% 기준 참고 금액입니다. 트림과 옵션, 보증금, 재고 및 계약 시점에 따라 월 납입금이 달라질 수 있습니다. 사진은 대표 이미지입니다.'
 }
 async function loadProduct(product,refresh=false){
  const seq=++sequence
  state.product=product
  if(refresh)productCache.delete(product)
  if(!productCache.has(product)){
   const portable=location.protocol==='file:'
   rows=portable?samples.filter(v=>v.product===product):[]
   dataState=portable?'example':'pending';render()
   let next
   try{next={rows:await catalog(product,request),status:'ok'}}
   catch{next={rows:samples.filter(v=>v.product===product),status:'offline'}}
   if(seq!==sequence)return
   if(active?.v?.sample && next.status==='ok'){
     const match=next.rows.find(v=>key(v)===key(active.v))
     if(match)active.problem='최신 목록을 받았습니다. 창을 닫고 같은 차량을 다시 선택해 주세요.'
     if(match)detailUI()
   }
   productCache.set(product,next)
  }
  if(seq!==sequence)return
  rows=productCache.get(product).rows
  dataState=productCache.get(product).status
  render()
 }
 function flash(msg){
   const el=$('#toast');el.textContent=msg;el.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.hidden=true,2100)
 }
 function like(v){
   if(!v)return
   const k=key(v);saved.has(k)?saved.delete(k):saved.add(k)
   try{localStorage.setItem(storageKey,JSON.stringify([...saved]))}catch{}
   render()
   if(dialog.open&&active)$('.like-in')?.setAttribute('aria-pressed',saved.has(k))
   else flash(saved.has(k)?'찜한 차량에 저장했습니다.':'찜 목록에서 삭제했습니다.')
 }
 function sheet(heading,kind,html=''){
   dialog.className=kind;$('#sheetTitle').textContent=heading;panel.innerHTML=html
   if(!dialog.open)dialog.showModal()
   dialog.scrollTop=0
 }
 const detailName=t=>t?.display_name||t?.name||'트림 상담'
 const optionRows=t=>(Array.isArray(t?.options)?t.options:[]).filter(o=>o&&o.id&&(o.name||o.display_name)&&o.is_available!==false)
 const colorRows=(t,side)=>(Array.isArray(t?.colors)?t.colors:[]).filter(c=>c?.id&&c.name&&c.type===side&&c.is_available!==false)
 function line(t,branch){
   const items=colorRows(t,branch)
   if(!items.length)return ''
   return `<h3>${branch==='interior'?'내장':'외장'} 색상</h3><div class="choices">${items.map((c,i)=>`<button data-side="${branch}" data-n="${i}" ${attr(c.id===active[branch]?.id)}><span class="swatch" style="background:${/^#[a-f\d]{6}$/i.test(c.hex)?c.hex:'#e4e8ef'}"></span>${safe(c.name)}</button>`).join('')}</div>`
 }
 function termGrid(k,name,values,fmt){
   return `<h3>${name}</h3><div class="seg">${values.map(v=>`<button data-term="${k}" data-n="${v}" ${attr(active[k]===v)}>${fmt(v)}</button>`).join('')}</div>`
 }
 function detailUI(){
   const {v,trim,trims,loading,problem,options,exterior}=active
   const all=optionRows(trim)
   const scroll=panel.querySelector('.variants')?.scrollTop||0
   const current=dialog.scrollTop
   panel.innerHTML=`<div class="cols"><div class="vehicle"><div class="preview">${logo(v.brand)}${img(v,exterior?.image_url)}</div>
    <div class="sub">${[labels[v.product],v.fuel,v.cat].filter(s=>s&&s!=='기타').map(safe).join('　·　')}</div>
    ${loading?'<p class="muted">트림과 옵션을 불러오고 있습니다.</p>':problem?`<p class="muted">${safe(problem)}</p>`:''}
    ${trims.length?`<h3>트림 선택</h3><div class="variants">${trims.map((t,i)=>`<button data-trim="${i}" ${attr(trim?.id===t.id)}><span>${safe(detailName(t))}</span><b>${amount(t.price)?money(t.price):''}</b></button>`).join('')}</div>`:''}
    ${line(trim,'exterior')}${line(trim,'interior')}
    ${all.length?`<h3>추가 옵션</h3><div class="choices">${all.map((o,i)=>`<button data-opt="${i}" ${attr(options.some(j=>j.id===o.id))}>${safe(detailName(o))} ${amount(o.price)?'+'+money(o.price):''}</button>`).join('')}</div>`:''}
    </div><div class="terms">${termGrid('term','계약 기간',[36,48,60],v=>v+'개월')}${termGrid('km','연간 주행거리',[10000,20000,30000],v=>v/10000+'만 km')}${termGrid('prepayment','선납금',[0,10,20,30],v=>v+'%')}
    <p class="muted" style="margin-top:11px">보증금 0% 기준으로 조회합니다.</p>
    <div id="quote" class="quote" role="status"></div><p class="muted">월 납입금은 재고, 심사 결과, 계약 시점에 따라 달라질 수 있습니다.</p>
    <div class="actionline"><button data-act="saveDetail" aria-label="이 차량 찜하기" class="like-in outline" ${attr(saved.has(key(v)))}>${icon('heart')}</button><button class="primary" data-act="ask">이 조건으로 상담하기</button></div></div></div>`
   if($('.variants'))$('.variants').scrollTop=scroll
   dialog.scrollTop=current
   updateQuote()
 }
 async function openVehicle(v){
   if(!v)return
   const a=active={v,term:60,km:10000,prepayment:0,options:[],trims:[],trim:null,exterior:null,interior:null,loading:!v.sample,seq:0,problem:v.sample?'예시 차량입니다. 트림과 옵션은 실시간 조회 후 선택할 수 있습니다.':''}
   sheet(title(v),'detail')
   detailUI()
   if(v.sample)return
   try{
     const result=await request('vehicles/'+encodeURIComponent(v.id)+'?product_type='+v.product+'&term=60&deposit_pct=0&guarantee_pct=0&mileage_limit=10000')
     const d=result?.data?.id?result.data:result
     if(active!==a)return
     if(!d||d.id!==v.id||d.is_published===false||d.available_product_types&&!d.available_product_types.includes(v.product))throw Error('vehicle')
     a.trims=activeTrims(d)
     a.trim=a.trims.find(t=>t.id===d.default_vehicle_trim_id)||a.trims[0]||null
     if(!a.trim)a.problem='현재 선택 가능한 트림은 상담을 통해 확인해 주세요.'
   }catch{a.problem='상세 정보를 불러오지 못했습니다. 상담에서 트림과 옵션을 확인해 주세요.'}
   if(active===a){a.loading=false;detailUI()}
 }
 function updateQuote(){
   const c=active,seq=++c.seq,box=$('#quote'),v=c.v
   clearTimeout(c.timer)
   c.controller?.abort()
   c.estimate=null
   const baseline=c.term===60&&c.km===10000&&!c.prepayment&&!c.options.length&&!c.exterior&&!c.interior&&(!c.trim||c.trim.id===v.defaultTrim)
   const unavailable=()=>{
     if(baseline&&v.price){
       box.innerHTML=`<small>${v.sample?'2026년 5월 예시':'차량 대표가'}</small><strong>월 ${money(v.price)}</strong><p>${v.sample?'현재 견적은 상담에서 확인해 주세요.':'선택한 트림의 견적은 별도 확인이 필요합니다.'}</p>`
     }else box.innerHTML='<small>선택 조건 월 납입금</small><strong>상담 시 확인</strong><p>이 조건의 검증된 금액을 확인할 수 없습니다.</p>'
   }
   if(!c.trim){unavailable();return}
   box.innerHTML='<small>예상 월 납입금</small><strong>견적 조회 중</strong><p>선택하신 조건을 확인하고 있습니다.</p>'
   c.timer=setTimeout(async()=>{
     c.controller=new AbortController()
     const body=instantBody(v,c)
     try{
       const response=await request('quotes/instant',body,c.controller.signal)
       if(active!==c||seq!==c.seq)return
       const price=quoteAmount(response,body)
       if(!price){unavailable();return}
       c.estimate=price.price
       box.innerHTML=`<small>예상 월 납입금</small><strong>월 ${money(price.price)}</strong><p>${c.term}개월 · 연 ${c.km/10000}만 km · 선납금 ${c.prepayment}%${price.scoped?' · 보증금 별도 확인':''}</p>`
     }catch{if(active===c&&seq===c.seq)unavailable()}
   },300)
 }
 function changeDetail(d){
   const c=active
   if(!c)return
   if(d.trim!=null){
     c.trim=c.trims[+d.trim];c.options=[];c.exterior=c.interior=null
   }else if(d.side){
     const opt=colorRows(c.trim,d.side)[+d.n]
     c[d.side]=c[d.side]===opt?null:opt
   }else if(d.opt!=null){
     const o=optionRows(c.trim)[+d.opt]
     c.options=c.options.includes(o)?c.options.filter(i=>i!==o):[...c.options,o]
   }else if(d.term){
     c[d.term]=+d.n
     $$('[data-term="'+d.term+'"]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.n===c[d.term]))
     updateQuote();return
   }
   detailUI()
 }
 function ask(){
   const c=active,v=c?.v,rental=(v?.product||state.product)==='RENTAL'
   const summary=v?[title(v)+' · '+labels[v.product],c.trim&&detailName(c.trim),[c.exterior?.name,c.interior?.name,...c.options.map(detailName)].filter(Boolean).join(', '),`${c.term}개월 · 연 ${c.km/10000}만 km · 선납금 ${c.prepayment}% · 보증금 0%`,c.estimate&&'예상 월 납입금 '+money(c.estimate)].filter(Boolean).join('\n'):''
   $('#askBody').innerHTML=`${v?`<div class="conditions"><div id="wish">${safe(summary)}</div><button data-act="copy" class="copy">조건 복사</button></div>`:''}
    ${rental?`<a class="primary" target="_blank" rel="noopener" href="${safe(rentalLink(v,c,location.search))}">리카에서 상담 신청</a><p class="muted" style="margin:12px 0 16px">${v?'차량과 이용 조건을 전달합니다. 트림과 색상은 신청 화면에서 다시 확인해 주세요. 추가 옵션은 조건을 복사해 상담사에게 알려주세요.':'리카 공식 페이지에서 연락처를 입력하면 상담을 신청할 수 있습니다.'}</p>`:`<p class="muted">${v?'조건을 복사해 카카오톡에 붙여 넣거나 전화로 알려주세요.':'희망 차량과 주행거리를 알려주시면 리스 상담을 받으실 수 있습니다.'}</p>`}
    <a class="linebtn" href="https://open.kakao.com/o/s7SanMki" target="_blank" rel="noopener noreferrer">${icon('chat')}카카오톡 상담<span>리카 담당자</span></a><a class="linebtn" href="tel:01065731038">${icon('phone')}전화 상담<span>010-6573-1038</span></a>`
   contact.showModal()
 }
 function guide(){
   sheet('이용안내','guideSheet',`<div class="guidecopy"><details open><summary>어떻게 견적을 비교하나요?</summary><p>상품과 제조사를 고르고 월 납입금, 차량 종류, 연료로 범위를 좁혀 보세요. 차량을 누르면 이용 기간과 연간 주행거리, 선납금을 조정할 수 있어요.</p></details>
   <details><summary>목록 가격과 상세 견적은 왜 다른가요?</summary><p>목록은 60개월, 연 1만 km, 선납금 0% 기준의 대표 금액입니다. 상세 화면은 선택한 트림, 옵션, 색상과 이용 조건으로 월 납입금을 다시 조회합니다. 예시 표시는 과거 자료입니다.</p></details>
   <details><summary>찜한 차량은 어디서 보나요?</summary><p>사진 위의 하트를 누른 후 상단 하트에서 확인하세요. 저장은 현재 브라우저에서만 유지되며 브라우저 설정에 따라 초기화될 수 있습니다.</p></details>
   <details><summary>상담 신청은 어떻게 하나요?</summary><p>장기렌트는 원하는 차량의 상세 화면에서 상담을 누른 뒤 리카 공식 페이지에서 신청합니다. 리스는 조건을 복사하고 카카오톡 또는 전화로 문의해 주세요.</p></details></div><button data-act="ask" class="primary" style="width:100%">간편상담</button>`)
 }
 async function showSaved(){
   const on=!state.saved
   Object.assign(state,blank,{saved:on})
   render()
   if(!on)return
   const other=state.product==='RENTAL'?'LEASE':'RENTAL'
   if(!productCache.has(other)&&[...saved].some(k=>k.startsWith(other+'|'))){
    try{const items=await catalog(other,request);productCache.set(other,{rows:items,status:'ok'})}
    catch{productCache.set(other,{rows:samples.filter(v=>v.product===other),status:'offline'})}
    if(state.saved)render()
   }
 }
 async function switchProduct(product){
   Object.assign(state,blank)
   slide=product==='LEASE'?2:0;banner()
   await loadProduct(product)
 }
 async function promo(){
   const entry=gift[slide],p=slide===2?'LEASE':'RENTAL'
   Object.assign(state,blank)
   await loadProduct(p)
   if(state.product!==p)return
   const target=rows.find(v=>norm(title(v)).includes(norm(entry[1])))||rows.find(v=>norm(v.name).includes(norm(entry[2])))
   if(target){openVehicle(target);return}
   state.q=entry[2];render()
 }
 async function action(e){
   const el=e.target.closest('button')
   if(!el)return
   const d=el.dataset
   if(d.product){if(dialog.open)dialog.close();return switchProduct(d.product)}
   if(d.k!=null){
    const target=edit||state
    target[d.k]=d.value===target[d.k]?'':d.value;target.limit=12
    if(edit)filterSheet();else render()
    const next=$$(edit?'#panel [data-k]':'#rail [data-k]').find(b=>b.dataset.k===d.k&&b.dataset.value===d.value);next?.focus({preventScroll:true});return
   }
   if(d.slide!=null){slide=+d.slide;banner();return}
   if(d.open!=null)return openVehicle(activeRows()[+d.open])
   if(d.like!=null)return like(activeRows()[+d.like])
   if(d.trim!=null||d.term||d.opt!=null||d.side)return changeDetail(d)
   switch(d.act){
    case 'home':window.scrollTo(0,0);return switchProduct('RENTAL')
    case 'guide':return guide()
    case 'saved':return showSaved()
    case 'menu':return sheet('전체 메뉴','allmenu',`<button class="linebtn" data-product="RENTAL">${icon('car')}신차 장기렌트</button><button class="linebtn" data-product="LEASE">${icon('car')}자동차 리스</button><button class="linebtn" data-act="guide">${icon('grid')}이용안내</button><button class="linebtn" data-act="ask">${icon('chat')}간편상담</button><a class="linebtn" href="https://recarplan.com/" target="_blank" rel="noopener">리카 홈페이지</a>`)
    case 'ask':return ask()
    case 'top':return window.scrollTo({top:0,behavior:'smooth'})
    case 'promo':return promo()
    case 'retry':return loadProduct(state.product,true)
    case 'clear':state.q='';state.limit=12;render();search.focus();return
    case 'reset':if(edit){Object.assign(edit,blank,{saved:state.saved});filterSheet()}else{Object.assign(state,blank);render()}return
    case 'filter':edit={...state};sheet('필터','sheetFilters');filterSheet();return
    case 'apply':Object.assign(state,edit);edit=null;dialog.close();return render()
    case 'more':state.limit+=12;return render()
    case 'dismiss':return dialog.close()
    case 'saveDetail':return like(active.v)
    case 'back':return contact.close()
    case 'copy':
     try{await navigator.clipboard.writeText($('#wish').textContent);el.textContent='조건 복사 완료'}
     catch{const range=document.createRange();range.selectNodeContents($('#wish'));const s=window.getSelection();s.removeAllRanges();s.addRange(range);el.textContent='선택한 조건을 복사해 주세요'}
   }
 }
 function boot(){
   document.addEventListener('error',event=>{
     const target=event.target
     if(target.tagName!=='IMG')return
     if(target.dataset.cut&&IMAGES[target.dataset.cut]){
       target.classList.add('cut');target.src=IMAGES[target.dataset.cut];delete target.dataset.cut;return
     }
     const rest=JSON.parse(target.dataset.altSrc||'[]')
     if(rest.length){
        const next=rest.shift();target.dataset.altSrc=JSON.stringify(rest);target.src=next
     }else if(target.classList.contains('car')){
       const text=document.createElement('span');text.textContent='사진 준비 중';text.className='muted';target.replaceWith(text)
     }else target.hidden=true
   },true)
   $('#symbol').src=IMAGES.mark
   $$('[data-icon]').forEach(el=>el.innerHTML=icon(el.dataset.icon))
   document.addEventListener('click',action)
   search.addEventListener('input',()=>{state.q=search.value;state.limit=12;render()})
   $('#sort').addEventListener('change',e=>{state.sort=e.target.value;state.limit=12;render()})
   window.addEventListener('scroll',()=>$('#top').hidden=window.scrollY<600,{passive:true})
   for(const box of [dialog,contact])box.addEventListener('click',e=>{
    if(e.target!==box)return
    const r=box.getBoundingClientRect()
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)box.close()
   })
   dialog.addEventListener('close',()=>{
     if(dialog.open)return
     edit=null
     if(active){clearTimeout(active.timer);active.controller?.abort();active=null}
   })
   banner()
   loadProduct(state.product)
 }
 boot()