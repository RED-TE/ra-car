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
 const $=q=>document.querySelector(q),$$=q=>Array.from(document.querySelectorAll(q))
 const dialog=$('#sheet'),panel=$('#panel'),contact=$('#contact'),search=$('#search')
 const icons={
 heart:'M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78L12 21.23l8.84-8.84a5.5 5.5 0 0 0 0-7.78Z',
 right:'m9 6 6 6-6 6',left:'m15 6-6 6 6 6',check:'M4 12l5 5L20 6',plus:'M12 5v14M5 12h14',
 compare:'M3 4h6v16H3zM15 4h6v16h-6z',
 search:'M16.5 16.5 21 21M19 11a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
 close:'M6 6l12 12M6 18 18 6',up:'m6 15 6-6 6 6',down:'m6 9 6 6 6-6',reset:'M3 4v6h6M3 10a9 9 0 1 1 1 7',
 sliders:'M4 6h8m4 0h4M4 18h4m4 0h8M16 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 sort:'M3 6h14M3 12h10M3 18h6M18 11v9m-3-3 3 3 3-3',grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
 }
 const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg>`
 const storageKey='demo-car-saved-2'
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
 const features=[
  {name:'아이오닉 5',label:'현대',desc:'전기 SUV',pic:'52'},
  {name:'GV70',label:'제네시스',desc:'중형 SUV',pic:'70'},
  {name:'쏘렌토',label:'기아',desc:'중형 SUV',pic:'28'}
 ]
 function banner(){
  const f=features[slide],n=features.length
  $('#banner').innerHTML=`<button class="feature f${slide}" data-act="promo" aria-label="${f.label} ${f.name} 장기렌트 상세 보기">
    <img class="hero-img" src="${IMAGES['hero'+slide]}" alt="" data-cut="${f.pic}">
    <span class="featureText"><span class="eyebrow">${f.label} <em></em> ${f.desc}</span>
    <strong>${f.name}</strong><span class="featureCTA">차량 살펴보기 ${icon('right')}</span></span></button>`
  $('#pagination').innerHTML=`<span class="meter"><b>0${slide+1}</b><span style="--p:${(slide+1)/n*100}%"></span>0${n}</span>
    <button data-slide="${(slide+n-1)%n}" aria-label="이전 추천 차량">${icon('left')}</button>
    <button data-slide="${(slide+1)%n}" aria-label="다음 추천 차량">${icon('right')}</button>`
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
 const compared=new Map()
 const priceLabel=v=>v.price?`<small>월</small> ${money(v.price)}${v.sample?'<span class="sample">예시</span>':''}`:'금액 미확인'
 const specs=v=>[v.cat==='기타'?'':v.cat,v.fuel==='전기·수소'?(/수소|넥쏘/.test(v.name)?'수소':'전기'):v.fuel].filter(Boolean).map(safe).join(' · ')
 function card(v){
  const i=activeRows().indexOf(v),label=safe(title(v)),picked=compared.has(key(v))
  return `<article>
    <button class="card" data-open="${i}" aria-label="${label} ${labels[v.product]} 견적 보기">
      <span class="make">${safe(v.brand)}${state.saved?' · '+labels[v.product]:''}</span>
      <strong class="carName">${safe(displayName(v))}</strong>
      <span class="photo">${img(v)}</span>
      <span class="meta">${specs(v)}</span>
      <span class="money">${priceLabel(v)}</span>
    </button>
    <button class="like" data-like="${i}" aria-label="${label} 찜" ${attr(saved.has(key(v)))}>${icon('heart')}</button>
    <button class="pick" data-pick="${i}" aria-label="${label} 비교" ${attr(picked)}>${icon(picked?'check':'plus')}${picked?'선택됨':'비교'}</button>
   </article>`
 }
 function toggleCompare(v){
  if(!v)return
  const k=key(v)
  if(compared.has(k))compared.delete(k)
  else if(compared.size>=3){flash('최대 3대까지 비교할 수 있어요. 비교함에서 차량을 빼 주세요.');return}
  else compared.set(k,v)
  render()
 }
 function showComparison(){
  const list=[...compared.values()]
  if(!list.length)return sheet('비교함','guideSheet',`<div class="empty">${icon('compare')}<h3>비교할 차량을 담아 보세요</h3><p class="muted">차량의 ‘+ 비교’를 누르면 최대 3대까지 함께 볼 수 있어요.</p><button class="primary" data-act="find">차량 찾기</button></div>`)
  const row=(name,fn)=>`<div class="comparisonRow"><div>${name}</div>${list.map((v,i)=>`<div>${fn(v,i)}</div>`).join('')}</div>`
  sheet('차량 비교 · '+list.length+' / 3','comparison',`<p class="muted">60개월 · 연 1만 km · 선납금 0% 기준입니다. 예시 금액은 2026년 5월 자료입니다.</p>
   <div class="matrix" style="--n:${list.length}">
    ${row('모델',(v,i)=>`<button class="remove" data-drop="${i}" aria-label="${safe(title(v))} 비교에서 빼기">${icon('close')}</button><button class="inspect" data-inspect="${i}">${img(v)}<small>${safe(v.brand)}</small><b>${safe(displayName(v))}</b></button>`)}
    ${row('상품',v=>labels[v.product])}
    ${row('차종',v=>safe(v.cat))}${row('연료',v=>safe(v.fuel||'미확인'))}
    ${row('월 납입금',v=>`<strong>${priceLabel(v)}</strong>`)}
   </div><div class="compareFoot"><button class="outline" data-act="find">${list.length===3?'목록으로':'차량 더 담기'}</button></div>`)
 }
 function quickTypes(){
  const distinct=new Set(activeRows().map(v=>v.cat))
  if(state.cat)distinct.add(state.cat)
  const options=['','SUV','세단','경차','승합·RV','기타'].filter(v=>!v||distinct.has(v))
  return options.map(v=>`<button data-k="cat" data-value="${v}" ${attr(state.cat===v)}>${v||'전체'}</button>`).join('')
 }
 function render(){
  const matches=filterRows(activeRows(),state,saved),chosen=keys.filter(k=>state[k])
  $('nav').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.product===state.product&&!state.saved))
  $('#rail').innerHTML=quickTypes()
  $('#compareBtn b').textContent=compared.size
  $('#hearts').setAttribute('aria-pressed',state.saved)
  $('#hearts b').hidden=!saved.size
  $('#hearts b').textContent=saved.size
  $('#openFilters b').textContent=chosen.length
  $('#openFilters b').hidden=!chosen.length
  $('#sort').value=state.sort
  $('#sortLabel').textContent=$('#sort').selectedOptions[0].textContent
  if(search.value!==state.q)search.value=state.q
  $('.search button').hidden=!state.q
  $('#chosen').innerHTML=chosen.filter(k=>k!=='cat').map(k=>`<button class="pill" data-k="${k}" data-value="">${safe(state[k])}${icon('close')}</button>`).join('')+(state.saved?`<button class="pill" data-act="saved">찜한 차량${icon('close')}</button>`:'')
  $('#count').innerHTML=(state.saved?'찜한 차':state.q||chosen.length?'검색 결과':'전체 차량')+' <b>'+matches.length+'</b>대'
  $('#context').innerHTML=dataState==='example'?'예시 가격 · 최신 목록 조회 중':dataState==='offline'&&!state.saved?'2026년 5월 예시 <button data-act="retry">다시 조회</button>':'60개월 · 연 1만 km · 선납금 0%'
  $('#grid').innerHTML=matches.length?matches.slice(0,state.limit).map(card).join(''):`<div class="empty">${icon(state.saved?'heart':'search')}<h3>${state.saved&&!saved.size?'찜한 차량이 없습니다':'조건에 맞는 차량이 없습니다'}</h3><p class="muted">${state.saved&&!saved.size?'마음에 드는 차량의 하트를 눌러보세요.':'검색어나 필터를 변경해 보세요.'}</p><button class="outline" data-act="reset">전체 차량 보기</button></div>`
  $('#more').hidden=state.limit>=matches.length
  $('#more').innerHTML=`차량 더 보기 ${Math.min(matches.length,state.limit)} / ${matches.length} ${icon('down')}`
  $('#notice').textContent=(dataState==='offline'||matches.some(v=>v.sample)?'예시 금액은 2026년 5월 자료입니다. ':'')+'목록은 60개월, 연 1만 km, 선납금 0% 기준 참고 금액입니다. 트림과 옵션, 보증금, 재고 및 계약 시점에 따라 월 납입금이 달라질 수 있습니다. 사진은 대표 이미지입니다.'
 }
 async function loadProduct(product,refresh=false){
  const seq=++sequence
  state.product=product
  if(refresh)productCache.delete(product)
  if(!productCache.has(product)){
   rows=samples.filter(v=>v.product===product)
   dataState='example';render()
   let next
   try{next={rows:await catalog(product,request),status:'ok'}}
   catch{next={rows:samples.filter(v=>v.product===product),status:'offline'}}
   if(seq!==sequence)return
   if(next.status==='ok'){
    for(const v of next.rows)if(compared.has(key(v)))compared.set(key(v),v)
    if(active?.v?.sample&&active.v.product===product){
     const match=next.rows.find(v=>key(v)===key(active.v))
     if(match)openVehicle(match,{term:active.term,km:active.km,prepayment:active.prepayment})
    }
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
 const detailName=t=>t?.display_name||t?.name||'기본 트림'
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
    <div class="actionline"><button data-act="saveDetail" aria-label="이 차량 찜하기" class="like-in outline" ${attr(saved.has(key(v)))}>${icon('heart')}</button><button class="primary" data-act="ask">선택 조건 요약</button></div></div></div>`
   if($('.variants'))$('.variants').scrollTop=scroll
   dialog.scrollTop=current
   updateQuote()
 }
 async function openVehicle(v,terms={}){
   if(!v)return
   const a=active={v,term:60,km:10000,prepayment:0,...terms,options:[],trims:[],trim:null,exterior:null,interior:null,loading:!v.sample,seq:0,problem:v.sample?'예시 차량입니다. 트림과 옵션은 실시간 조회 후 선택할 수 있습니다.':''}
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
     if(!a.trim)a.problem='현재 선택할 수 있는 트림이 없습니다.'
   }catch{a.problem='상세 정보를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'}
   if(active===a){a.loading=false;detailUI()}
 }
 function updateQuote(){
   const c=active,seq=++c.seq,box=$('#quote'),v=c.v
   clearTimeout(c.timer)
   c.controller?.abort()
   c.estimate=null;c.reference=null;c.scoped=false
   const baseline=c.term===60&&c.km===10000&&!c.prepayment&&!c.options.length&&!c.exterior&&!c.interior&&(!c.trim||c.trim.id===v.defaultTrim)
   const unavailable=()=>{
     if(baseline&&v.price){
       c.reference=v.price
       box.innerHTML=`<small>${v.sample?'2026년 5월 예시':'차량 대표가'}</small><strong>월 ${money(v.price)}</strong><p>${v.sample?'예시 금액은 현재 견적과 다를 수 있습니다.':'선택한 트림의 견적은 별도 확인이 필요합니다.'}</p>`
     }else box.innerHTML='<small>선택 조건 월 납입금</small><strong>금액 미확인</strong><p>이 조건의 검증된 금액을 확인할 수 없습니다.</p>'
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
       c.estimate=price.price;c.scoped=price.scoped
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
   const c=active
   if(!c)return
   const v=c.v
   const summary=['DEMO · '+title(v)+' · '+labels[v.product],c.trim&&detailName(c.trim),[c.exterior?.name,c.interior?.name,...c.options.map(detailName)].filter(Boolean).join(', '),`${c.term}개월 · 연 ${c.km/10000}만 km · 선납금 ${c.prepayment}% · 보증금 0%`,c.estimate?'예상 월 납입금 '+money(c.estimate)+(c.scoped?' (보증금 조건 미확인)':''):c.reference?(v.sample?'2026년 5월 예시 ':'대표가 ')+'월 '+money(c.reference):'선택 조건의 월 납입금 미확인'].filter(Boolean).join('\n')
   $('#askBody').innerHTML=`<div class="conditions"><div id="wish">${safe(summary)}</div></div><p class="muted">체험용 요약입니다. 상담이나 계약은 접수되지 않습니다.</p><button data-act="copy" class="primary">조건 복사</button>`
   contact.showModal()
 }
 function guide(){
   sheet('DEMO 이용 가이드','guideSheet',`<div class="guidecopy"><details open><summary>차량을 어떻게 비교하나요?</summary><p>장기렌트 또는 자동차 리스를 선택한 뒤 차량의 ‘+ 비교’를 눌러 보세요. 비교함에서 두 상품을 합쳐 최대 3대의 월 납입금과 사양을 볼 수 있습니다. 모델명을 누르면 상세 화면으로 이동합니다.</p></details>
   <details><summary>월 납입금은 어떤 기준인가요?</summary><p>목록은 60개월, 연 1만 km, 선납금 0% 기준입니다. 상세 화면에서 트림과 이용 조건을 바꾸면 해당 조건으로 견적을 조회합니다. 연결이 어려울 때는 2026년 5월 자료에 ‘예시’를 표시하며 선택 조건에 맞는 가격을 임의로 계산하지 않습니다.</p></details>
   <details><summary>찜한 차량과 비교함은 어디에 저장되나요?</summary><p>하트를 누른 차량은 현재 브라우저에 저장됩니다. 비교함은 페이지를 새로 열면 비워집니다.</p></details>
   <details><summary>실제 상담이 접수되나요?</summary><p>데모에서는 차량과 견적을 조회하고 선택 조건을 복사할 수 있습니다. 연락처를 받거나 상담을 신청하는 기능은 없습니다.</p></details></div>`)
 }
 function browse(){
  $('#browse').scrollIntoView({block:'start'})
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
   await loadProduct(product)
 }
 function promo(){
   const f=features[slide]
   const candidates=productCache.get('RENTAL')?.rows||samples.filter(v=>v.product==='RENTAL')
   const target=candidates.find(v=>norm(displayName(v))===norm(f.name))||candidates.find(v=>norm(v.name).includes(norm(f.name)))
   if(!target){flash('현재 조회 가능한 차량이 없습니다.');return}
   openVehicle(target)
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
   if(d.pick!=null)return toggleCompare(activeRows()[+d.pick])
   if(d.drop!=null){
    toggleCompare([...compared.values()][+d.drop])
    if(compared.size)showComparison();else dialog.close()
    return
   }
   if(d.inspect!=null)return openVehicle([...compared.values()][+d.inspect])
   if(d.slide!=null){
    const which=el.getAttribute?.('aria-label')
    slide=+d.slide;banner()
    if(which)$('#pagination [aria-label="'+which+'"]')?.focus({preventScroll:true})
    return
   }
   if(d.open!=null)return openVehicle(activeRows()[+d.open])
   if(d.like!=null)return like(activeRows()[+d.like])
   if(d.trim!=null||d.term||d.opt!=null||d.side)return changeDetail(d)
   switch(d.act){
    case 'home':slide=0;banner();window.scrollTo(0,0);return switchProduct('RENTAL')
    case 'guide':return guide()
    case 'saved':browse();return showSaved()
    case 'browse':return browse()
    case 'compare':return showComparison()
    case 'find':dialog.close();return browse()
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