const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
require.extensions['.ts']=(mod,file)=>mod._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText,file);
const {mediaUrl,parseMediaRef,resolveMediaRef,decodeDataImage,isDataImage}=require('../src/lib/media.ts');

const png='data:image/png;base64,'+Buffer.from('fake-png-bytes').toString('base64');
const jpg='data:image/jpeg;base64,'+Buffer.from('other-bytes').toString('base64');

// Data URIs become short, versioned URLs; URLs and /assets paths pass through unchanged.
const url=mediaUrl('product','abc-123',0,png,640);
assert.match(url,/^\/media\/product\/abc-123\/0\?v=[a-f0-9]{12}&w=640$/);
assert.equal(mediaUrl('product','abc-123',0,png,640),url,'stable for same image');
assert.notEqual(mediaUrl('product','abc-123',0,jpg,640),url,'version changes when image changes');
assert.equal(mediaUrl('product','x',0,'https://cdn.example/a.png'),'https://cdn.example/a.png');
assert.equal(mediaUrl('content','x',0,'/assets/hero.png'),'/assets/hero.png');
assert.equal(mediaUrl('content','x',0,null),'');

// A URL sent back on save resolves to the stored image of the same record only.
assert.deepEqual(parseMediaRef(url),{kind:'product',id:'abc-123',index:0});
assert.equal(resolveMediaRef(url,'product','abc-123',[png]),png);
assert.equal(resolveMediaRef(mediaUrl('product','abc-123',1,jpg),'product','abc-123',[png,jpg]),jpg);
assert.equal(resolveMediaRef(png,'product','abc-123',[]),png,'new uploads pass through');
assert.throws(()=>resolveMediaRef(url,'product','other-id',[png]),/Ảnh không hợp lệ/);
assert.throws(()=>resolveMediaRef(url,'product','abc-123',[]),/Ảnh không hợp lệ/);
assert.equal(parseMediaRef('/media/product/../etc/0?v=aaaaaaaaaaaa'),null);
assert.equal(parseMediaRef('https://evil.example/media/product/a/0?v=aaaaaaaaaaaa'),null);

// Decoding.
assert.ok(isDataImage(png)&&!isDataImage('/assets/x.png'));
const d=decodeDataImage(jpg);assert.equal(d.type,'image/jpeg');assert.equal(d.bytes.toString(),'other-bytes');
assert.equal(decodeDataImage('data:text/html;base64,PGI+'),null);
console.log('PASS media: data images become cacheable URLs, round-trip safely on save, and reject foreign or malformed refs');
