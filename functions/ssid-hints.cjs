// Name patterns, not device identification or proof of ownership or connectivity.
// HP: https://support.hp.com/us-en/document/ish_1841315-1637332-16
// Epson: https://files.support.epson.com/docid/other/npd7005-00_en.pdf#page=442
// LG: https://www.lg.com/uk/support/product-support/troubleshoot/help-library/cs-CT41000011-20153113661923/
const conventions=[
 [/^(?:DIRECT-(?:[A-Z0-9]{2}[-_ ])?HP(?=$|[^A-Z]|DESKJET|LASERJET|OFFICEJET|ENVY|SMART[ -]?TANK)|HP[-_ ]PRINT[-_ ])/i,
  'HP 프린터의 Wi-Fi Direct일 가능성이 있어요. 학교 공유기를 거치지 않고 기기에서 프린터로 인쇄를 보내는 용도예요.'],
 [/^DIRECT-(?:[A-Z0-9]{2}[-_ ])?EPSON(?=$|[^A-Z]|\d)/i,
  'Epson 프린터의 Wi-Fi Direct일 가능성이 있어요. 기기를 프린터에 직접 연결하는 용도예요.'],
 [/^LGE(?:[_ -](?:AC2?|AIR)(?=$|[^A-Z]|\d)|WHISEN)/i,
  'LG 에어컨을 ThinQ 앱에 처음 등록할 때 쓰는 연결용 네트워크일 가능성이 있어요.'],
 [/^(?:SAMSUNG[ _-]+)?STICK[ _-]*VACUUM/i,
  '무선청소기의 초기 연결 설정용 네트워크일 가능성이 있어요.'],
 [/^(?:SMART[ _-]?LIFE|TUYA)(?:$|[ _.-])/i,
  '스마트홈 기기를 앱에 등록할 때 쓰는 연결용 네트워크일 수 있어요. 이름만으로는 가전 종류를 알 수 없어요.'],
];
function knownSsidHint(ssid){
 if(typeof ssid!=='string')return null;
 const shown=ssid.replace(/[\x00-\x1f\x7f]+/g,' ').trim();
 if(!shown||shown.length>80)return null;
 const hit=conventions.find(([prefix])=>prefix.test(shown));
 if(hit)return {ssid:shown,description:hit[1],specific:true};
 if(/^DIRECT-\S/i.test(shown))return {ssid:shown,description:'기기 간 직접 연결용 Wi-Fi일 수 있어요. DIRECT 이름만으로 프린터나 제조사를 특정할 수 없어요.',specific:false};
 return null;
}
function ssidHintLines(readings,modelHints){
 const known=new Map();
 for(const v of readings){
  const h=knownSsidHint(v?.ssid);
  if(h&&!known.has(h.ssid.toLowerCase()))known.set(h.ssid.toLowerCase(),h);
 }
 const cleaner=s=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f]+/g,' ').trim().slice(0,280):'';
 const others=Array.isArray(modelHints)?modelHints.map(cleaner).filter(Boolean).filter(s=>{
  const lc=s.toLowerCase();
  return ![...known.values()].some(h=>lc.includes(h.ssid.toLowerCase()))&&readings.some(v=>v?.ssid?.length>=4&&lc.includes(v.ssid.toLowerCase()));
 }):[];
 return [...[...known.values()].filter(h=>h.specific).map(h=>h.ssid+' — '+h.description),...new Set(others),
  ...[...known.values()].filter(h=>!h.specific).map(h=>h.ssid+' — '+h.description)].slice(0,8);
}
module.exports={knownSsidHint,ssidHintLines};
