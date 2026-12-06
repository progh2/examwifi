import {test} from 'node:test';
import assert from 'node:assert/strict';
import {orderedRooms,parseRoute} from '../docs/room-order.mjs';
test('route names normalize, unlisted rooms come after the route, and archived rooms stay hidden',()=>{
 const rooms=['특별 점검실','2-10','1-2','2학년 3반','2-2','3-1'].map(name=>({name,archived:name==='1-2'}));
 const route=parseRoute('2–3, 특별점검실\n2학년 3반, 등록전');
 assert.deepEqual(route,['2–3','특별점검실','등록전']);
 assert.deepEqual(orderedRooms(rooms,'route',route).map(r=>r.name),['2학년 3반','특별 점검실','2-2','2-10','3-1']);
 assert.deepEqual(orderedRooms(rooms,'class',route).map(r=>r.name),['2-2','2학년 3반','2-10','3-1','특별 점검실']);
});
