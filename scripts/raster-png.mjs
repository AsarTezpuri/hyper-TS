import { deflateSync, inflateSync } from "node:zlib";
const SIGNATURE=Buffer.from([137,80,78,71,13,10,26,10]);
const finite=v=>Number.isFinite(Number(v));
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
function crc32(b){let c=0xffffffff;for(const v of b){c^=v;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;}
function chunk(type,data){const n=Buffer.from(type),o=Buffer.alloc(data.length+12);o.writeUInt32BE(data.length);n.copy(o,4);data.copy(o,8);o.writeUInt32BE(crc32(o.subarray(4,8+data.length)),8+data.length);return o;}
function decode(buffer,label){
 if(!Buffer.isBuffer(buffer)||buffer.length<33||!buffer.subarray(0,8).equals(SIGNATURE))throw new Error(label+" must be a valid PNG buffer.");
 let off=8,w=0,h=0,depth=0,type=-1,interlace=0;const ids=[];
 while(off+12<=buffer.length){const len=buffer.readUInt32BE(off),name=buffer.toString("ascii",off+4,off+8);if(len>buffer.length-off-12)throw new Error(label+" contains a truncated PNG chunk.");const d=buffer.subarray(off+8,off+8+len);if(name==="IHDR"){w=d.readUInt32BE(0);h=d.readUInt32BE(4);depth=d[8];type=d[9];interlace=d[12];}else if(name==="IDAT")ids.push(d);else if(name==="IEND")break;off+=len+12;}
 if(!w||!h||w*h>1e8||depth!==8||interlace!==0||![0,2,6].includes(type))throw new Error(label+" must be non-interlaced 8-bit grayscale, RGB or RGBA PNG.");
 const ch=type===6?4:type===2?3:1,stride=w*ch,raw=inflateSync(Buffer.concat(ids));if(raw.length!==(stride+1)*h)throw new Error(label+" has an invalid decompressed pixel length.");const pixels=Buffer.alloc(stride*h);
 for(let y=0;y<h;y++){const f=raw[y*(stride+1)],row=y*stride,prior=row-stride,base=y*(stride+1)+1;for(let x=0;x<stride;x++){const v=raw[base+x],a=x>=ch?pixels[row+x-ch]:0,b=y?pixels[prior+x]:0,c=y&&x>=ch?pixels[prior+x-ch]:0;let p=0;if(f===1)p=a;else if(f===2)p=b;else if(f===3)p=Math.floor((a+b)/2);else if(f===4)p=paeth(a,b,c);else if(f!==0)throw new Error(label+" uses an unsupported PNG filter.");pixels[row+x]=(v+p)&255;}}
 return{width:w,height:h,colorType:type,channels:ch,pixels};
}
function encode(width,height,pixels){const raw=Buffer.alloc((width*4+1)*height);for(let y=0;y<height;y++){const at=y*(width*4+1);raw[at]=0;pixels.copy(raw,at+1,y*width*4,(y+1)*width*4);}const ih=Buffer.alloc(13);ih.writeUInt32BE(width);ih.writeUInt32BE(height,4);ih[8]=8;ih[9]=6;return Buffer.concat([SIGNATURE,chunk("IHDR",ih),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);}
function rgba(image){if(image.colorType===6)return Buffer.from(image.pixels);const out=Buffer.alloc(image.width*image.height*4);for(let i=0,j=0;i<image.pixels.length;i+=image.channels,j+=4){if(image.colorType===0)out[j]=out[j+1]=out[j+2]=image.pixels[i];else{out[j]=image.pixels[i];out[j+1]=image.pixels[i+1];out[j+2]=image.pixels[i+2];}out[j+3]=255;}return out;}
function components(mask,w,h){const seen=new Uint8Array(mask.length),q=new Int32Array(mask.length);let n=0;for(let i=0;i<mask.length;i++){if(!mask[i]||seen[i])continue;n++;let head=0,tail=0;q[tail++]=i;seen[i]=1;while(head<tail){const p=q[head++],x=p%w,y=(p/w)|0;if(x&&mask[p-1]&&!seen[p-1]){seen[p-1]=1;q[tail++]=p-1;}if(x+1<w&&mask[p+1]&&!seen[p+1]){seen[p+1]=1;q[tail++]=p+1;}if(y&&mask[p-w]&&!seen[p-w]){seen[p-w]=1;q[tail++]=p-w;}if(y+1<h&&mask[p+w]&&!seen[p+w]){seen[p+w]=1;q[tail++]=p+w;}}}return n;}
/** Apply a grayscale segmentation matte as fractional alpha, retaining soft edges. */
export function refineRasterCutout(sourcePng,maskPng,options={}){
 const source=decode(sourcePng,"Raster source"),mask=decode(maskPng,"Raster mask");
 if(mask.colorType!==0)throw new Error("Raster mask must be an 8-bit grayscale PNG.");
 if(source.width!==mask.width||source.height!==mask.height)throw new Error("Raster source and mask dimensions must match exactly.");
 const maxBorderLeakRatio=options.maxBorderLeakRatio??0.005;if(!finite(maxBorderLeakRatio)||maxBorderLeakRatio<0||maxBorderLeakRatio>1)throw new Error("Raster border-leak threshold must be between 0 and 1.");
 const out=rgba(source),m=mask.pixels,total=m.length,binary=Buffer.alloc(total);let foreground=0,partial=0,border=0;
 for(let i=0;i<total;i++){const a=m[i];if(a){foreground++;binary[i]=1;if(a<255)partial++;const x=i%source.width,y=(i/source.width)|0;if(!x||!y||x===source.width-1||y===source.height-1)border++;}out[i*4+3]=Math.round(out[i*4+3]*a/255);}
 if(!foreground)throw new Error("Raster mask is empty; no character pixels were segmented.");
 const metrics={coverageRatio:foreground/total,edgeLeakRatio:border/foreground,softEdgeRatio:partial/foreground,connectedComponents:components(binary,source.width,source.height)};
 if(metrics.edgeLeakRatio>maxBorderLeakRatio)throw new Error("Raster matte touches too much of the canvas boundary; likely background leakage.");
 return Object.freeze({png:encode(source.width,source.height,out),width:source.width,height:source.height,metrics:Object.freeze(metrics)});
}
export function encodeRasterRgbaPng(width,height,pixels){if(!Number.isInteger(width)||width<1||!Number.isInteger(height)||height<1||!Buffer.isBuffer(pixels)||pixels.length!==width*height*4)throw new Error("Raster RGBA PNG encoding needs positive dimensions and an exact RGBA pixel buffer.");return encode(width,height,pixels);}
