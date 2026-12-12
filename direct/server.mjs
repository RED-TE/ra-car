// Run with node direct/server.mjs. No keys, cookies or customer information are used.
import http from 'node:http'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { extname } from 'node:path'
import { execFile } from 'node:child_process'
import { runInNewContext } from 'node:vm'

const root = new URL(existsSync(new URL('./dist/index.html',import.meta.url))?'./dist/':'./',import.meta.url)
const source = file => readFileSync(new URL(file,root), 'utf8')
const assets = runInNewContext(source('catalog.js') + '\n;typeof ASSET_PATHS==="object" ? Object.values(ASSET_PATHS) : []')
const allowed = new Set(assets.map(p => '/'+p))
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg'}
const base = 'https://api.recarplan.com/api/v1/'
const publicFiles = new Map([
  ['/',source('index.html')],['/index.html',source('index.html')],
  ['/catalog.js',source('catalog.js')],['/direct.css',source('direct.css')],
  ['/direct.js',source('direct.js').replace('const API_BASE="'+base+'"','const API_BASE="/api/v1/"')]
])

function apiPath(path, method) {
  if (method === 'GET') return /^vehicles\/(?:[\w-]{1,128})?$/.test(path)
  return method === 'POST' && path === 'quotes/instant'
}
export function createServer(transport=fetch) {
 return http.createServer(async(req,res)=>{
  const answer=(status,data='',type='text/plain; charset=utf-8')=>{
   res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY'})
   res.end(data)
  }
  try{
   if(!/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(req.headers.host||''))return answer(403)
   const url=new URL(req.url,'http://localhost'),path=decodeURIComponent(url.pathname)
   if(path.startsWith('/api/v1/')){
    const endpoint=path.slice(8)
    if(!apiPath(endpoint,req.method))return answer(404)
    if(req.headers.origin && req.headers.origin!=='http://'+req.headers.host)return answer(403)
    if(req.headers['sec-fetch-site']==='cross-site')return answer(403)
    const target=new URL(endpoint,base)
    for(const [k,v] of url.searchParams){
     if(!/^(page|size|sort|product_type|term|deposit_pct|guarantee_pct|mileage_limit)$/.test(k)||!/^([0-9]{1,6}|RENTAL|LEASE|display_order)$/.test(v))return answer(400)
     target.searchParams.set(k,v)
    }
    const options={method:req.method,redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Accept':'application/json'}}
    if(req.method==='POST'){
      if(!req.headers['content-type']?.startsWith('application/json'))return answer(415)
      let bytes=0,parts=[]
      for await(const part of req){bytes+=part.length;if(bytes>16384)return answer(413);parts.push(part)}
      let o
      try{o=JSON.parse(Buffer.concat(parts).toString('utf8'))}catch{return answer(400)}
      const id=s=>typeof s==='string'&&/^[\w-]{1,128}$/.test(s)
      const selection=o?.selection
      if(!id(o?.vehicle_id)||!id(selection?.vehicle_trim_id)||!Array.isArray(selection.selected_option_ids)||!selection.selected_option_ids.every(id)||
       !['RENTAL','LEASE'].includes(o.product_type)||![36,48,60].includes(o.term)||![0,10,20,30].includes(o.prepayment_pct)||
       ![10000,20000,30000].includes(o.mileage_limit))return answer(400)
      const chosen={vehicle_trim_id:selection.vehicle_trim_id,selected_option_ids:selection.selected_option_ids}
      for(const k of ['exterior_color_id','interior_color_id'])if(selection[k]!=null){if(!id(selection[k]))return answer(400);chosen[k]=selection[k]}
      options.body=JSON.stringify({vehicle_id:o.vehicle_id,selection_contract_version:'selection_v1',selection:chosen,product_type:o.product_type,term:o.term,prepayment_pct:o.prepayment_pct,guarantee:0,guarantee_pct:0,mileage_limit:o.mileage_limit})
      options.headers['Content-Type']='application/json'
    }
    const resp=await transport(target.href,options)
    if(!resp.ok)return answer(resp.status)
    return answer(200,JSON.stringify(await resp.json()),'application/json')
   }
   if(req.method!=='GET'&&req.method!=='HEAD')return answer(405)
   if(publicFiles.has(path))return answer(200,publicFiles.get(path),types[extname(path)]||types['.html'])
   if(allowed.has(path))return answer(200,readFileSync(new URL('..'+path,import.meta.url)),types[extname(path)])
   return answer(404)
  }catch{return answer(502)}
 })
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||5634)
 const site=createServer()
 site.on('error',err=>{console.error(err.code==='EADDRINUSE'?'This port is in use. Close the previous server or change PORT.':err.message);process.exitCode=1})
 site.listen(port,'127.0.0.1',()=>{
   const url='http://127.0.0.1:'+site.address().port+'/'
   console.log('RE:CAR '+url+'  |  Press Ctrl+C to stop.')
   if(process.platform==='win32'&&process.argv.includes('--open'))execFile('explorer.exe',[url],{windowsHide:true},()=>{})
 })
}
