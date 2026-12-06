const providers=new Set(['openai','anthropic']);
const validApiKey=key=>typeof key==='string'&&/^[!-~]{12,300}$/.test(key);
const validModel=id=>typeof id==='string'&&/^[a-zA-Z0-9._:-]{2,60}$/.test(id);
// OpenAI's list endpoint has no input/output capabilities. Admit known vision
// families and their dated snapshots, not audio, realtime, images or codex.
const openAIVision=/^(?:gpt-(?:4o(?:-mini)?|4\.1(?:-mini|-nano)?|5(?:\.\d+)?(?:-mini|-nano|-pro|-sol|-terra|-luna)?|6(?:\.\d+)?-(?:astra|sol|terra|luna))|chat-latest|o[134](?:-mini|-pro)?)(?:-\d{4}-\d{2}-\d{2})?$/;
const openAITextOnly=/^(?:gpt-5\.3(?:-\d{4}-\d{2}-\d{2})?|o1-mini(?:-\d{4}-\d{2}-\d{2})?)$/;
const claudeVision=id=>/^claude-(?:3(?:-5|-7)?-(?:haiku|sonnet|opus)|(?:haiku|sonnet|opus)-4)(?:-|$)/.test(id);
function supportsImage(provider,m){
 if(!validModel(m?.id))return false;
 if(provider==='anthropic')return m.lifecycle!=='retired'&&
  (m.capabilities?.image_input?.supported??claudeVision(m.id))===true;
 return openAIVision.test(m.id)&&!openAITextOnly.test(m.id);
}
function upstreamError(code){return Object.assign(new Error('AI model lookup failed'),{code});}
async function listModels({provider,apiKey},f=fetch){
 if(!providers.has(provider)||!validApiKey(apiKey))throw upstreamError('INVALID');
 const claude=provider==='anthropic';
 const url=new URL(claude?'https://api.anthropic.com/v1/models':'https://api.openai.com/v1/models');
 const headers=claude?{'x-api-key':apiKey,'anthropic-version':'2026-10-21'}:{Authorization:'Bearer '+apiKey};
 const catalog=new Map(),signal=AbortSignal.timeout(18000);
 if(claude)url.searchParams.set('limit','100');
 for(let i=0;i<8;i++){
  const res=await f(url.toString(),{headers,signal,redirect:'error'});
  if(!res.ok)throw upstreamError([401,403].includes(res.status)?'UPSTREAM_AUTH':[402,429].includes(res.status)?'UPSTREAM_LIMIT':'UPSTREAM_ERROR');
  const result=await res.json();if(!Array.isArray(result.data))throw upstreamError('UPSTREAM_ERROR');
  for(const m of result.data)if(supportsImage(provider,m)&&!catalog.has(m.id)){
   const label=claude&&typeof m.display_name==='string'&&m.display_name!==m.id?m.display_name.slice(0,90)+' ('+m.id+')':m.id;
   catalog.set(m.id,{id:m.id,label,created:Number(claude?Date.parse(m.created_at):m.created)||0});
  }
  if(!claude||!result.has_more)break;
  if(typeof result.last_id!=='string'||!result.last_id||url.searchParams.get('after_id')===result.last_id)throw upstreamError('UPSTREAM_ERROR');
  url.searchParams.set('after_id',result.last_id);
 }
 return [...catalog.values()].sort((a,b)=>{
  const dated=id=>Number(/-\d{4}-\d{2}-\d{2}$/.test(id));
  return dated(a.id)-dated(b.id)||b.created-a.created||b.id.localeCompare(a.id,undefined,{numeric:true});
 }).map(({id,label})=>({id,label}));
}
module.exports={providers,validApiKey,listModels};
