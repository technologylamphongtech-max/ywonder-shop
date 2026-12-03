import {NextRequest,NextResponse} from 'next/server';
import {rows} from '../../../../../lib/db';
import {productImages} from '../../../../../lib/product-detail';
import {decodeDataImage,MEDIA_WIDTHS} from '../../../../../lib/media';

export const dynamic='force-dynamic';

// Small in-process cache of encoded images (bounded by total bytes).
const cache=new Map<string,{type:string;body:Buffer}>();
let cacheBytes=0;
const CACHE_LIMIT=48*1024*1024;
function remember(key:string,value:{type:string;body:Buffer}){
 if(value.body.length>CACHE_LIMIT/4)return;
 while(cacheBytes+value.body.length>CACHE_LIMIT&&cache.size){const [k,v]=cache.entries().next().value as [string,{body:Buffer}];cache.delete(k);cacheBytes-=v.body.length}
 cache.set(key,value);cacheBytes+=value.body.length;
}

let sharpModule:any;
async function loadSharp(){
 if(sharpModule===undefined){try{sharpModule=(await import('sharp')).default}catch{sharpModule=null}}
 return sharpModule;
}

async function source(kind:string,id:string,index:number):Promise<string|null>{
 if(kind==='product'){
  const product=(await rows('SELECT image,imagesJson FROM MarketProduct WHERE id=? AND active<>-1 LIMIT 1',id))[0];
  return product?productImages(product)[index]||null:null;
 }
 if(kind==='content'&&index===0){
  const content=(await rows('SELECT image FROM MarketContent WHERE id=? LIMIT 1',id))[0];
  return content?.image||null;
 }
 return null;
}

export async function GET(req:NextRequest,{params}:{params:{kind:string;id:string;index:string}}){
 const index=Number(params.index);
 if(!['product','content'].includes(params.kind)||!/^[A-Za-z0-9_-]{1,100}$/.test(params.id)||!Number.isInteger(index)||index<0||index>9)return new NextResponse('Not found',{status:404});
 const requested=Number(req.nextUrl.searchParams.get('w')||0);
 const width=MEDIA_WIDTHS.find(w=>w>=requested)||(requested?MEDIA_WIDTHS[MEDIA_WIDTHS.length-1]:0);
 const version=req.nextUrl.searchParams.get('v')||'';
 const key=`${params.kind}:${params.id}:${index}:${version}:${width}`;
 const headers={'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'};
 const hit=cache.get(key);
 if(hit)return new NextResponse(new Uint8Array(hit.body),{headers:{...headers,'Content-Type':hit.type}});

 const src=await source(params.kind,params.id,index);
 if(!src)return new NextResponse('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 const decoded=decodeDataImage(src);
 if(!decoded){
  // Stored value is already a URL (HTTPS or /assets path): send the browser there.
  if(/^https:\/\//.test(src)||/^\/assets\//.test(src))return NextResponse.redirect(new URL(src,req.nextUrl.origin),{status:308});
  return new NextResponse('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
 }
 let out={type:decoded.type,body:decoded.bytes};
 const sharp=await loadSharp();
 if(sharp&&decoded.type!=='image/gif'){
  try{
   const pipeline=sharp(decoded.bytes,{failOn:'none'}).rotate();
   if(width)pipeline.resize({width,withoutEnlargement:true});
   const body:Buffer=await pipeline.webp({quality:78,effort:4}).toBuffer();
   if(body.length<decoded.bytes.length||width)out={type:'image/webp',body};
  }catch(error){console.error('media resize',params.kind,params.id,index,error)}
 }
 remember(key,out);
 return new NextResponse(new Uint8Array(out.body),{headers:{...headers,'Content-Type':out.type}});
}
