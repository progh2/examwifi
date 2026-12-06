import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createPhotoCache,imageBlob} from '../docs/photo-cache.mjs';
const jpeg=()=>new Blob([Uint8Array.of(255,216,255,224,255,217)],{type:'text/plain'});
test('JPEG bytes get an image type even if storage gave text or no MIME',async()=>{
 assert.equal((await imageBlob(jpeg())).type,'image/jpeg');
 await assert.rejects(()=>imageBlob(new Blob(['<html>not an image</html>'],{type:'text/plain'})),/사진 형식/);
});
test('immutable photo cache deduplicates requests, bounds memory and can be cleared',async()=>{
 const cache=createPhotoCache({maxBytes:12,maxEntries:2});let requests=0;
 const get=key=>cache.get(key,()=>{requests++;return jpeg();});
 const [a,b]=await Promise.all([get('p1'),get('p1')]);
 assert.equal(a,b);assert.equal(requests,1);
 assert.equal(await get('p1'),a);assert.equal(requests,1);
 await get('p2');await get('p3');await get('p1');assert.equal(requests,4);
 cache.remove('p1');await get('p1');assert.equal(requests,5);
 cache.clear();await get('p1');assert.equal(requests,6);
});
test('logout does not let an older download repopulate the cache',async()=>{
 const cache=createPhotoCache();let release;
 const first=cache.get('p',()=>new Promise(resolve=>release=resolve));
 await Promise.resolve();
 cache.clear();release(jpeg());await first;
 let requested=false;await cache.get('p',()=>{requested=true;return jpeg();});assert.equal(requested,true);
});
