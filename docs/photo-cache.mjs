// Correct the MIME type rather than navigating a browser to a raw Blob URL.
export async function imageBlob(blob){
 if(!(blob instanceof Blob)||blob.size<4)throw Error('저장된 이미지가 비어 있어요.');
 const bytes=new Uint8Array(await blob.slice(0,12).arrayBuffer());
 const jpeg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 const png=bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47&&bytes[4]===0x0d&&bytes[5]===0x0a&&bytes[6]===0x1a&&bytes[7]===0x0a;
 const webp=bytes.length>=12&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP';
 const type=jpeg?'image/jpeg':png?'image/png':webp?'image/webp':'';
 if(!type)throw Error('지원되는 사진 형식이 아니에요.');
 return blob.type===type?blob:blob.slice(0,blob.size,type);
}
// Private photos stay in this tab only, never in a shared browser disk cache.
export function createPhotoCache({maxBytes=32*1024*1024,maxEntries=60}={}){
 const ready=new Map(),pending=new Map();let bytes=0;
 const removeCached=key=>{const item=ready.get(key);if(item){bytes-=item.size;ready.delete(key);}};
 const save=(key,item)=>{
  removeCached(key);
  if(item.size>maxBytes)return;
  ready.set(key,item);bytes+=item.size;
  while(ready.size&&(bytes>maxBytes||ready.size>maxEntries))removeCached(ready.keys().next().value);
 };
 return {
  get(key,loader){
   if(ready.has(key)){const item=ready.get(key);ready.delete(key);ready.set(key,item);return Promise.resolve(item);}
   if(pending.has(key))return pending.get(key);
   const task=Promise.resolve().then(loader).then(imageBlob).then(item=>{if(pending.get(key)===task)save(key,item);return item;}).finally(()=>{if(pending.get(key)===task)pending.delete(key);});
   pending.set(key,task);return task;
  },
  prime(key,blob){if(blob instanceof Blob&&/^image\/(jpeg|png|webp)$/.test(blob.type)){pending.delete(key);save(key,blob);}},
  remove(key){pending.delete(key);removeCached(key);},
  clear(){pending.clear();ready.clear();bytes=0;},
 };
}
