const {test}=require('node:test');
const assert=require('node:assert/strict');
const {knownSsidHint,ssidHintLines}=require('../functions/ssid-hints.cjs');
test('recognized SSIDs explain the purpose without needing an AI guess',()=>{
 for(const ssid of ['DIRECT-AB-HP OfficeJet','direct-hp…','DIRECT-HPDeskJet','HP-Print-12-LaserJet']){
  assert.match(knownSsidHint(ssid).description,/HP 프린터.*Wi-Fi Direct/);
 }
 assert.match(knownSsidHint('DIRECT-E3-EPSON-ABCD').description,/Epson 프린터/);
 assert.match(knownSsidHint('LGE_AC2_99').description,/LG 에어컨/);
 assert.match(knownSsidHint('SAMSUNG StickVacuum_…').description,/무선청소기/);
 assert.match(knownSsidHint('SmartLife-123').description,/가전 종류를 알 수 없/);
});
test('generic names do not identify a model and invented notes are excluded',()=>{
 assert.equal(knownSsidHint('ORDINARY-HOTSPOT'),null);
 assert.equal(knownSsidHint('DIRECT-TV').specific,false);
 const rows=['DIRECT-AB-HP…','LGE_AC-AB','DIRECT-TV'].map(ssid=>({ssid}));
 const lines=ssidHintLines([...rows,...rows],['DIRECT-AB-HP… — duplicate','Unseen-ABC — invented']);
 assert.equal(lines.length,3);
 assert.ok(lines.every(row=>!row.includes('invented')&&!row.includes('duplicate')));
});
