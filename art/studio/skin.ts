// Orthographic soft solids for PawCoup. All lengths here are in supersampled pixels.
// Spline skins share a depth buffer with analytic markings and small details.
const START:usize = 65536;
const STRIDE:i32 = 32;  // depth, packed colour, 3 normals, part, finish, signed coverage
let width:i32=0, height:i32=0, unit:f32=1, border:f32=0;
let output:usize=0;
const empty:f32=-1e6;
@inline function sat(x:f32):f32 { return min<f32>(1,max<f32>(0,x)); }
@inline function byte(x:f32):u32 { return u32(min<f32>(255,max<f32>(0,x+0.5))); }
@inline function tint(a:u32,b:u32,t:f32):u32 {
  const u:f32=1-t;
  return (byte(f32((a>>16)&255)*u+f32((b>>16)&255)*t)<<16) |
         (byte(f32((a>>8)&255)*u+f32((b>>8)&255)*t)<<8) |
          byte(f32(a&255)*u+f32(b&255)*t);
}
export function clear(w:i32,h:i32,k:f32,stroke:f32):usize {
  width=w;height=h;unit=k;border=stroke;
  const total=w*h;
  output=START+total*STRIDE;
  const pages=i32((output+total*8+65535+8192)>>16);
  if(pages>memory.size() && memory.grow(pages-memory.size())==-1) return 0;
  // One circular basis for every loft in this frame. The block is above both ring buffers.
  const circle=output+total*8+6144;
  const steps=unit>3?48:32;
  for(let j=0;j<=steps;j++){
    const angle=f32(j)*6.28318530718/f32(steps);
    store<f32>(circle+j*8,Mathf.sin(angle));
    store<f32>(circle+4+j*8,Mathf.cos(angle));
  }
  for(let i:usize=START;i<output;i+=STRIDE) {
    store<f32>(i,empty);store<f32>(i+28,empty);
  }
  return output;
}

// A negative family paints the corresponding positive family's surface. It never changes depth.
// A zero family is a prop or an expression, a positive one is a connected skin region.
export function solid(x:f32,y:f32,z:f32,
  ax:f32,ay:f32,az:f32,bx:f32,by:f32,bz:f32,cx:f32,cy:f32,cz:f32,
  color:u32,family:i32,join:f32,finish:i32):void {
  const xx=ax*ax+bx*bx+cx*cx, xy=ax*ay+bx*by+cx*cy, yy=ay*ay+by*by+cy*cy;
  const xz=ax*az+bx*bz+cx*cz, yz=ay*az+by*bz+cy*cz, zz=az*az+bz*bz+cz*cz;
  const det=xx*yy-xy*xy;
  if (det<0.00001) return;
  const a=yy/det,b=-xy/det,c=xx/det;
  const sx=a*xz+b*yz,sy=b*xz+c*yz;
  const thick=max<f32>(0.00001,zz-xz*sx-yz*sy);
  const radius=Mathf.sqrt(thick);
  const paint=family<0;
  const soft=join*unit;
  const pad=paint?f32(1):f32(1.25);
  const w=Mathf.sqrt(xx)+pad,h=Mathf.sqrt(yy)+pad;
  const left=max<i32>(0,i32(x-w)),right=min<i32>(width,i32(x+w)+1);
  const top=max<i32>(0,i32(y-h)),bottom=min<i32>(height,i32(y+h)+1);
  for (let j=top;j<bottom;j++) {
    const dy=f32(j)+0.5-y;
    let addr:usize=START+(j*width+left)*STRIDE;
    const bd=b*dy,cd=c*dy,zr=z+sy*dy;
    for(let i=left;i<right;i++,addr+=STRIDE) {
      const dx=f32(i)+0.5-x;
      const gx=a*dx+bd,gy=b*dx+cd;
      const q=f32(1)-dx*gx-dy*gy;
      const old=load<f32>(addr);
      const mid=zr+sx*dx;
      if(paint){
        if(q<=0 || old==empty || load<i32>(addr+20)!=-family)continue;
        const dz=old-mid;
        const f=q-dz*dz/thick;
        if (f<0)continue;
        const opacity=sat(f*min<f32>(Mathf.sqrt(xx),Mathf.sqrt(yy))/(join>0 ? 2*join : 1.4));
        store<u32>(addr+4,tint(load<u32>(addr+4),color,opacity));
        continue;
      }
      const oldSD=load<f32>(addr+28);
      if(q<0 && oldSD>0)continue;
      // First-order distance at the boundary, adjusted for the curvature of the projected conic.
      const g2=gx*gx+gy*gy;
      const sd=q>0.65?f32(1000):q/(Mathf.sqrt(max<f32>(1e-9,g2))*2);
      if(sd < -.55)continue;
      const dz=radius*Mathf.sqrt(max<f32>(0,q));
      const depth=mid+dz;
      const shared=family>0 && old!=empty && load<i32>(addr+20)==family && soft>0;
      store<f32>(addr+28,max<f32>(sd,oldSD));
      if(q<0 && sd<=oldSD)continue;
      if(q>=0 && oldSD>0 && depth<=old-(shared?soft:f32(0)))continue;
      const nz=dz/thick;
      let nx=gx-sx*nz,ny=gy-sy*nz;
      const inv=f32(1)/Mathf.sqrt(max<f32>(1e-12,nx*nx+ny*ny+nz*nz));
      nx*=inv;ny*=inv;
      let zn=nz*inv;
      fragment(addr,depth,nx,ny,zn,color,family,finish,shared,sd,old,oldSD,soft);
    }
  }
}
@inline function fragment(addr:usize,depth:f32,nx:f32,ny:f32,zn:f32,color:u32,family:i32,finish:i32,shared:bool,sd:f32,old:f32,oldSD:f32,soft:f32):void{
  let finalZ=depth;
  let ink=color;
  if(shared && sd>=0 && oldSD>0 && depth<old+soft) {
    const t=sat(.5+.5*(depth-old)/soft);
    const u=f32(1)-t;
    finalZ=t*depth+u*old+soft*t*u;
    nx=load<f32>(addr+8)*u+nx*t;
    ny=load<f32>(addr+12)*u+ny*t;
    zn=load<f32>(addr+16)*u+zn*t;
    const norm=f32(1)/Mathf.sqrt(max<f32>(.001,nx*nx+ny*ny+zn*zn));
    nx*=norm;ny*=norm;zn*=norm;
    if(load<u32>(addr+4)!=color)ink=tint(load<u32>(addr+4),color,sat(.5+(depth-old)*.67/unit));
  }
  store<f32>(addr,finalZ);store<u32>(addr+4,ink);
  store<f32>(addr+8,nx);store<f32>(addr+12,ny);store<f32>(addr+16,zn);
  store<i32>(addr+20,family);store<i32>(addr+24,finish);
}

// A continuously tapered swept sphere. The visible point is the global maximum
// of z(t) + sqrt(r(t)^2 - lateralDistance(t)^2), including both round end caps.
export function capsule(ax:f32,ay:f32,az:f32,bx:f32,by:f32,bz:f32,r0:f32,r1:f32,color:u32,family:i32,join:f32,finish:i32):void{
  const dx=bx-ax,dy=by-ay,dz=bz-az,dr=r1-r0;
  const l=dx*dx+dy*dy-dr*dr;
  const soft=join*unit;
  const left=max<i32>(0,i32(min<f32>(ax-r0,bx-r1)-1));
  const right=min<i32>(width,i32(max<f32>(ax+r0,bx+r1)+2));
  const top=max<i32>(0,i32(min<f32>(ay-r0,by-r1)-1));
  const bottom=min<i32>(height,i32(max<f32>(ay+r0,by+r1)+2));
  const inv=f32(1)/max<f32>(.0001,l);
  const shift=dz*Mathf.sqrt(inv/max<f32>(.0001,l+dz*dz));
  for(let j=top;j<bottom;j++){
    const y=f32(j)+.5-ay;
    let addr:usize=START+(j*width+left)*STRIDE;
    for(let i=left;i<right;i++,addr+=STRIDE){
      const x=f32(i)+.5-ax;
      const base=r0*r0-x*x-y*y;
      const e=x*dx+y*dy+r0*dr;
      const end=base+2*e-l;
      let u:f32=0;
      if(l>.0001)u=sat(e*inv);
      else if(end>base)u=1;
      const radius=r0+u*dr;
      const best=base+u*(2*e-u*l);
      const oldSD=load<f32>(addr+28);
      if(best < -radius-1 || (best<0&&oldSD>0))continue;
      const sd=best/(2*radius);
      if(sd<-.55)continue;
      store<f32>(addr+28,max<f32>(sd,oldSD));
      if(best<0&&sd<=oldSD)continue;
      if(best>0){
        if(l>.0001){
          const peak=base+e*e*inv;
          u=sat(e*inv+shift*Mathf.sqrt(max<f32>(0,peak)));
        }else if(base>=0&&end>=0){
          u=az+Mathf.sqrt(base)>bz+Mathf.sqrt(end)?0:1;
        }
      }
      const nx=x-dx*u,ny=y-dy*u,r=r0+u*dr;
      const nz=Mathf.sqrt(max<f32>(0,r*r-nx*nx-ny*ny));
      const depth=az+dz*u+nz;
      const old=load<f32>(addr);
      const shared=family>0 && old!=empty && load<i32>(addr+20)==family && soft>0;
      if(best>=0&&oldSD>0&&depth<=old-(shared?soft:f32(0)))continue;
      const ir=f32(1)/r;
      fragment(addr,depth,nx*ir,ny*ir,nz*ir,color,family,finish,shared,sd,old,oldSD,soft);
    }
  }
}
// Rasterize a single swept, variable-section spline skin. Each input ring is a
// center, two radius vectors, and the colour of the material at that station.
export function rings():usize{return output+width*height*8}
@inline function triangle(p:usize,q:usize,r:usize,color:u32,across:u32,family:i32,lining:i32):void{
   const x=load<f32>(p),y=load<f32>(p+4),z=load<f32>(p+8);
   const bx=load<f32>(q),by=load<f32>(q+4),bz=load<f32>(q+8);
   const cx=load<f32>(r),cy=load<f32>(r+4),cz=load<f32>(r+8);
   const ux=bx-x,uy=by-y,vx=cx-x,vy=cy-y;
   const det=ux*vy-uy*vx;
   // Each closed loft is wound from its base to its tip. Only the outward
   // side can win the orthographic depth test.
   if(det<.00001)return;
   // The tests below are at pixel centres. Most triangles in the small
   // cursor have no centre in their box, so reject those before division.
   const x1=max<i32>(0,i32(min<f32>(x,min<f32>(bx,cx))+.4999));
   const x2=min<i32>(width,i32(max<f32>(x,max<f32>(bx,cx))+.5001));
   const y1=max<i32>(0,i32(min<f32>(y,min<f32>(by,cy))+.4999));
   const y2=min<i32>(height,i32(max<f32>(y,max<f32>(by,cy))+.5001));
   if(x1>=x2 || y1>=y2)return;
   const inv=f32(1)/det;
   for(let j=y1;j<y2;j++){
     const dy=f32(j)+.5-y;
     let addr:usize=START+(j*width+x1)*STRIDE;
     for(let i=x1;i<x2;i++,addr+=STRIDE){
        const dx=f32(i)+.5-x;
        const uu=dx*vy-dy*vx;
        if(uu<-.00001*det||uu>1.00001*det)continue;
        const vv=dy*ux-dx*uy;
        if(vv<-.00001*det||uu+vv>1.00001*det)continue;
        const u=uu*inv,v=vv*inv;
        const depth=z+(bz-z)*u+(cz-z)*v;
        const old=load<f32>(addr);
        const oldSD=load<f32>(addr+28);
        if(oldSD>0&&depth<=old)continue;
        let paint=across==color?color:tint(color,across,u+v);
        if (lining>=0) {
          const t:f32=(f32(1)-u-v)*load<f32>(p+12)+u*load<f32>(q+12)+v*load<f32>(r+12);
          paint=tint(paint,u32(lining),sat(t*8.9+.5));
        }
        store<f32>(addr+28,max<f32>(oldSD,.64));
        store<f32>(addr,depth);store<u32>(addr+4,paint);
        store<f32>(addr+8,0);store<f32>(addr+12,0);store<f32>(addr+16,1);
        store<i32>(addr+20,family);store<i32>(addr+24,0);
     }
   }
}
export function loft(n:i32,family:i32,lining:i32):void{
  const block=rings(),a=block+4400;
  const step=unit>3?48:32;
  const offset=(step+1)*16;
  const circle=block+6144;
  for(let i=0;i<n;i++){
    const start=block+44*i;
    const pos=a+offset*(i&1),prev=a+offset*(1-(i&1));
    const color=u32(load<f32>(start+36));
    // Interpolate a wash of colour along the paw or folded ear. A sharp
    // boundary, e.g. the bands on the tail, is an intentional change of coat.
    const prior=i?u32(load<f32>(start-8)):color;
    const tiny=abs(i32((prior>>16)&255)-i32((color>>16)&255))+
               abs(i32((prior>>8)&255)-i32((color>>8)&255))+
               abs(i32(prior&255)-i32(color&255))<26;
    const adjacent=tiny?prior:color;
    for(let j=0;j<=step;j++){
       const s=load<f32>(circle+j*8),c=load<f32>(circle+4+j*8);
       const pt=pos+j*16;
       if(lining>=0)store<f32>(pt+12,s-load<f32>(start+40));
       for(let k=0;k<12;k+=4){
         const v=start+k;
         store<f32>(pt+k,load<f32>(v)+load<f32>(v+12)*c+load<f32>(v+24)*s);
       }
       if(i>0&&j>0){
         const last=prev+j*16;
         triangle(pt-16,last-16,last,color,adjacent,family,lining);
         triangle(last,pt,pt-16,adjacent,color,family,lining);
       }
    }
  }
}

@inline function occlusion(addr:usize,z:f32,offset:f32):f32{
  const other=load<f32>(addr);
  if(other==empty || load<f32>(addr+28)<0)return 0;
  const dist=(other-z)*offset;
  return sat((dist-.25)*.45)*sat(1.6-dist*.105);
}
// Signed coverage and sticker contour are separate. A chamfer pass extends only the
// external silhouette, irrespective of how flat or tilted the source geometry was.
@inline function cover(p:usize):f32{return load<f32>(p+28)}
function outline():void{
 const row=width*STRIDE;
 const k:f32=1.41421356;
 for(let j=1;j<height-1;j++){
   let p:usize=START+j*row+STRIDE;
   for(let i=1;i<width-1;i++,p+=STRIDE){
     let d=cover(p);
     if(d<=-.5){
       const h=max<f32>(cover(p-STRIDE),cover(p-row));
       const v=max<f32>(cover(p-row-STRIDE),cover(p-row+STRIDE));
       d=max<f32>(d,max<f32>(min<f32>(.5,h)-1,min<f32>(.5,v)-k));
       if(d>=-border-1)store<f32>(p+28,d);
     }
   }
 }
 for(let j=height-2;j>0;j--){
   let p:usize=START+j*row+(width-2)*STRIDE;
   for(let i=width-2;i>0;i--,p-=STRIDE){
     let d=cover(p);
     if(d<=-.5){
       const h=max<f32>(cover(p+STRIDE),cover(p+row));
       const v=max<f32>(cover(p+row+STRIDE),cover(p+row-STRIDE));
       d=max<f32>(d,max<f32>(min<f32>(.5,h)-1,min<f32>(.5,v)-k));
       if(d>=-border-1)store<f32>(p+28,d);
     }
   }
 }
}
// Smooth the combined silhouette, independently of the underlying control count.
// A separable approximation to heat flow rounds both inward and outward joins.
// No per-bone contours or per-primitive drop shadows are drawn.
function soften(src:usize,dst:usize,length:i32,lines:i32,step:i32,next:i32,r:i32):void{
  const scale=f32(1)/f32((r<<1)+1);
  for(let j=0;j<lines;j++){
    let a=src+next*j,b=dst+next*j;
    let total:f32=0;
    for(let i=0;i<r;i++) total+=load<f32>(a+i*step);
    for(let i=0;i<length;i++){
      if(i+r<length)total+=load<f32>(a+(i+r)*step);
      if(i>r)total-=load<f32>(a+(i-r-1)*step);
      store<f32>(b+i*step,total*scale);
    }
  }
}
// Keep the column sums in one cache line group instead of striding down the image.
function vertical(src:usize,dst:usize,r:i32):void{
  const sums=rings(),row=width*4;
  const scale=f32(1)/f32((r<<1)+1);
  memory.fill(sums,0,row);
  for(let y=0;y<r;y++){
    for(let j=0;j<row;j+=4)store<f32>(sums+j,load<f32>(sums+j)+load<f32>(src+y*row+j));
  }
  for(let y=0;y<height;y++){
    const enter=src+(y+r)*row,leave=src+(y-r-1)*row;
    for(let j=0;j<row;j+=4){
      let sum=load<f32>(sums+j);
      if(y+r<height)sum+=load<f32>(enter+j);
      if(y>r)sum-=load<f32>(leave+j);
      store<f32>(sums+j,sum);
      store<f32>(dst+j,sum*scale);
    }
    dst+=row;
  }
}
function inherit(p:usize,x:i32,y:i32,r:i32):bool{
  // Extend the original material along the inward normal. The input mask
  // is read-only throughout the pass, so a preceding pixel cannot smear colour.
  const i=x+y*width,q=output+4*i;
  const mask=output+4*width*height;
  if(x==0||y==0||x>=width-1||y>=height-1)return false;
  const dx=load<f32>(q+4)-load<f32>(q-4);
  const dy=load<f32>(q+4*width)-load<f32>(q-4*width);
  const m=f32(1)/Mathf.sqrt(max<f32>(.0000001,dx*dx+dy*dy));
  let best:usize=0;
  for(let d=1;d<=r;d++){
     const sx=i32(f32(x)+.5+dx*m*f32(d)),sy=i32(f32(y)+.5+dy*m*f32(d));
     if(sx<0||sy<0||sx>=width||sy>=height)break;
     const index=sy*width+sx;
     if(load<f32>(mask+index*4)>.49){best=START+index*STRIDE;break}
  }
  if(!best){
    let minD=r*r*2+1;
    for(let j=max<i32>(0,y-r);j<=min<i32>(height-1,y+r);j++){
      const sum=(j-y)*(j-y);
      for(let k=max<i32>(0,x-r);k<=min<i32>(width-1,x+r);k++){
        const dist=sum+(k-x)*(k-x);
        if(dist>=minD)continue;
        if(load<f32>(mask+(j*width+k)*4)>.49){
            best=START+(j*width+k)*STRIDE;minD=dist;
        }
      }
    }
  }
  if(!best)return false;
  memory.copy(p,best,28);
  return true;
}
function melt(strength:f32):void{
  const r=max<i32>(1,i32(unit*strength));
  const tmp=output+(width*height<<2);
  const row=width<<2;
  for(let k=0;k<width*height;k++) store<f32>(output+(k<<2),sat(.5+cover(START+k*STRIDE)));
  for(let pass=0;pass<3;pass++){
    soften(output,tmp,width,height,4,row,r);
    vertical(tmp,output,r);
  }
  for(let k=0;k<width*height;k++) store<f32>(tmp+(k<<2),sat(.5+cover(START+k*STRIDE)));
  const gain=(f32(r)+.5)*2.506;
  let p:usize=START,q:usize=output;
  for(let j=0;j<height;j++){
    for(let i=0;i<width;i++,p+=STRIDE,q+=4){
      const raw=cover(p),field=load<f32>(q);
      if((field>.995&&raw>.5)||(field<.005&&raw==empty))continue;
      const family=load<i32>(p+20);
      // Delicate loose props (bamboo, grains) and a curled tail retain their width.
      const keep=raw>-.5&&(family==4||family==5||family==0);
      let sd=(field-.455)*gain;
      if(keep)sd=max<f32>(sd,raw);
      if(sd>-.5&&raw<=-.5&&!inherit(p,i,j,3*r+2))sd=-1;
      if(!keep && field<.005)sd=empty;
      store<f32>(p+28,sd>-.5?sd:empty);
    }
  }
}
export function shade(strength:f32,plain:i32):void{
  if(strength>0)melt(strength);
  if(border>0)outline();
  const stride=width*STRIDE;
  const s=max<i32>(1,i32(unit*.59));
  const adjust=f32(1)/f32(s);
  let pos:usize=START,dst=output;
  for(let j=0;j<height;j++){
    for(let i=0;i<width;i++,pos+=STRIDE,dst+=4){
      const edge=load<f32>(pos+28);
      if(edge<=-border-.5){store<u32>(dst,0);continue}
      const line=border>0;
      const alpha=byte(255*sat(edge+border+.5));
      if(line&&edge<=-.5){store<u32>(dst,(alpha<<24)|0x00feffff);continue}
      const nx=load<f32>(pos+8),ny=load<f32>(pos+12),nz=load<f32>(pos+16);
      const finish=load<i32>(pos+24);
      const raw=load<u32>(pos+4);
      let r=f32((raw>>16)&255),g=f32((raw>>8)&255),b=f32(raw&255);
      const z=load<f32>(pos);
      let ao:f32=0;
      if(i>=s&&i<width-s&&j>=s&&j<height-s){
        ao=(occlusion(pos-stride*s,z,adjust)+occlusion(pos+stride*s,z,adjust)
         +occlusion(pos-s*STRIDE,z,adjust)+occlusion(pos+s*STRIDE,z,adjust))*.25;
      }
      const nd= -nx*.39-ny*.68+nz*.61;
      const facing=sat(.5+nd*.56);
      const shadow=f32(1)-facing;
      const glossy=finish==1;
      let value:f32=1-shadow*.017-ao*.109-.021*sat(f32(j)/f32(height));
      let shine:f32=2*sat(.94-f32(j)/f32(height));
      if(glossy||finish==3){
        value=1-ao*.12-shadow*.15;
        const x=nx+.36,y=ny+.46;
        const spec=sat((glossy?.071:.029)-(x*x+y*y));
        const sparkle=sat(.009-((nx-.38)*(nx-.38)+(ny-.1)*(ny-.1)));
        shine=glossy?2+sat(spec*54)*247+sat(sparkle*148)*160:3+sat(spec*64)*86;
        r+=sat(ny)*44;g+=sat(ny)*21;b+=sat(ny)*11;
      }
      if(finish==2){value=1;shine=0}
      const warm=finish==0?shadow*f32(.009):f32(0);
      let red=r*(value+warm)+shine;
      let green=g*value+shine;
      let blue=b*(value-warm*.22)+shine+ao*3;
      if(plain!=0){red=39;green=32;blue=39;}
      if(line&&edge<.5){
        const t=sat(edge+.5);
        red=255+(red-255)*t;green=255+(green-255)*t;blue=254+(blue-254)*t;
      }
      store<u32>(dst,(alpha<<24)|(byte(blue)<<16)|(byte(green)<<8)|byte(red));
    }
  }
}
