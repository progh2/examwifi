import {test} from 'node:test';
import assert from 'node:assert/strict';
import {packCheck,unpackCheck,MAX_READINGS} from '../docs/record-readings.mjs';
test('preserves the visible list beyond eight within the existing Firebase data shape',()=>{
 const values=Array.from({length:MAX_READINGS},(_,i)=>({ssid:'Network '+i,channel:i%11+1,dbm:-70,truncated:false}));
 const data={bands:{24:{readings:values}}},packed=packCheck(data);
 assert.ok(packed.bands[24].readingsJson.length<6200);
 assert.deepEqual(unpackCheck(packed),data);
});
