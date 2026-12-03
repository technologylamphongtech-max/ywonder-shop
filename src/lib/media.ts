import {createHash} from 'crypto';

// Product and content images are stored in the database as base64 data URIs.
// Sending them inline made /api/market ~20 MB. Public responses now carry a short
// URL instead; /media/<kind>/<id>/<index> decodes, resizes and caches the image.

export type MediaKind='product'|'content';
export const MEDIA_WIDTHS=[320,640,960,1280] as const;

export const isDataImage=(value:unknown):value is string=>typeof value==='string'&&value.startsWith('data:image/');

const versions=new Map<string,string>();
function version(source:string):string{
 const key=source.length+':'+source.slice(-96);
 let v=versions.get(key);
 if(!v){v=createHash('sha1').update(source).digest('hex').slice(0,12);if(versions.size>2000)versions.clear();versions.set(key,v)}
 return v;
}

/** Public URL for an image; non-data values (HTTPS URLs, /assets paths) are returned unchanged. */
export function mediaUrl(kind:MediaKind,id:string,index:number,source:unknown,width?:number):string{
 if(!isDataImage(source))return typeof source==='string'?source:'';
 return `/media/${kind}/${encodeURIComponent(id)}/${index}?v=${version(source)}${width?`&w=${width}`:''}`;
}

const REF=/^\/media\/(product|content)\/([A-Za-z0-9_-]{1,100})\/([0-9])\?v=[a-f0-9]{12}(?:&w=[0-9]{2,4})?$/;

/** Recognise a /media URL that a client sent back (e.g. when re-saving a product). */
export function parseMediaRef(value:unknown):{kind:MediaKind;id:string;index:number}|null{
 const m=typeof value==='string'?REF.exec(value):null;
 return m?{kind:m[1] as MediaKind,id:m[2],index:Number(m[3])}:null;
}

/** Map a /media URL for this record back to the stored source; anything else is returned unchanged. */
export function resolveMediaRef(value:unknown,kind:MediaKind,id:string,stored:string[]):unknown{
 const ref=parseMediaRef(value);
 if(!ref)return value;
 if(ref.kind!==kind||ref.id!==id||!stored[ref.index])throw new Error('Ảnh không hợp lệ, vui lòng chọn lại ảnh');
 return stored[ref.index];
}

export function decodeDataImage(source:string):{type:string;bytes:Buffer}|null{
 const m=/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(source);
 return m?{type:m[1]==='image/jpg'?'image/jpeg':m[1],bytes:Buffer.from(m[2],'base64')}:null;
}
