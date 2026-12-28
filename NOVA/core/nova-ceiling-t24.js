/* NOVA BTP — MOTEUR GÉOMÉTRIQUE DE PRÉ-IMPLANTATION T24 0.3.1
   Unité interne : mm. Dépendance : NOVA_GEOMETRY.
   Intersection réelle du contour avec chaque module par triangulation + clipping.
   Ossature/suspentes/charges restent soumises aux règles du système fabricant validé. */
(function(global){
"use strict";
const VERSION="0.3.1", EPS=1e-7, AREA_EPS=1e-4, MODULE=600;
// Budgets de ressources (pas des limites physiques ni des prescriptions fabricant).
const MAX_VERTICES=512, MAX_CELLS=20000, MAX_WORK=2000000;
const num=(v,n)=>{const x=Number(v);if(!Number.isFinite(x))throw new Error((n||"Valeur")+" invalide.");return x;};
function geometry(){if(!global.NOVA_GEOMETRY||typeof global.NOVA_GEOMETRY.validatePolygon!=="function")throw new Error("Charger NOVA GEOMETRY avant NOVA T24.");return global.NOVA_GEOMETRY;}
function cross(a,b,c){return geometry().cross(a,b,c);}
function signedArea(poly){return geometry().signedArea(poly);}
function area(poly){return poly.length<3?0:Math.abs(signedArea(poly));}
function rotate(p,o,a){const x=p.x-o.x,y=p.y-o.y,c=Math.cos(a),s=Math.sin(a);return{x:x*c+y*s,y:-x*s+y*c};}
function unrotate(p,o,a){const c=Math.cos(a),s=Math.sin(a);return{x:o.x+p.x*c-p.y*s,y:o.y+p.x*s+p.y*c};}
function bounds(ps){return ps.reduce((b,p)=>({minX:Math.min(b.minX,p.x),minY:Math.min(b.minY,p.y),maxX:Math.max(b.maxX,p.x),maxY:Math.max(b.maxY,p.y)}),{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity});}
function inTriangle(p,a,b,c,sign){const e=EPS*10;return sign*cross(a,b,p)>=-e&&sign*cross(b,c,p)>=-e&&sign*cross(c,a,p)>=-e;}
function triangulate(poly){
 const sign=signedArea(poly)>=0?1:-1,ids=poly.map((_,i)=>i),triangles=[];
 let guard=0;
 while(ids.length>3&&guard++<poly.length*poly.length){
  let clipped=false;
  for(let k=0;k<ids.length;k++){
   const ia=ids[(k-1+ids.length)%ids.length],ib=ids[k],ic=ids[(k+1)%ids.length],a=poly[ia],b=poly[ib],c=poly[ic];
   if(sign*cross(a,b,c)<=EPS)continue;
   let occupied=false;
   for(const id of ids){if(id===ia||id===ib||id===ic)continue;if(inTriangle(poly[id],a,b,c,sign)){occupied=true;break;}}
   if(occupied)continue;
   triangles.push([a,b,c]);ids.splice(k,1);clipped=true;break;
  }
  if(!clipped)throw new Error("Triangulation impossible : contour dégénéré ou auto-intersecté.");
 }
 if(ids.length===3)triangles.push(ids.map(i=>poly[i]));
 if(!triangles.length)throw new Error("Aucun triangle géométrique calculable.");
 const source=area(poly),sum=triangles.reduce((s,t)=>s+area(t),0);
 if(Math.abs(source-sum)>Math.max(AREA_EPS,source*1e-8))throw new Error("Contrôle de triangulation échoué.");
 return triangles;
}
function clipEdge(poly,inside,intersect){
 if(!poly.length)return[];
 const out=[];
 for(let i=0;i<poly.length;i++){
  const cur=poly[i],prev=poly[(i+poly.length-1)%poly.length],ci=inside(cur),pi=inside(prev);
  if(ci){if(!pi)out.push(intersect(prev,cur));out.push(cur);}
  else if(pi)out.push(intersect(prev,cur));
 }
 return out;
}
function clipTriangleRect(tri,r){
 let p=tri.slice();
 p=clipEdge(p,v=>v.x>=r.minX-EPS,(a,b)=>({x:r.minX,y:a.y+(b.y-a.y)*(r.minX-a.x)/(b.x-a.x)}));
 p=clipEdge(p,v=>v.x<=r.maxX+EPS,(a,b)=>({x:r.maxX,y:a.y+(b.y-a.y)*(r.maxX-a.x)/(b.x-a.x)}));
 p=clipEdge(p,v=>v.y>=r.minY-EPS,(a,b)=>({x:a.x+(b.x-a.x)*(r.minY-a.y)/(b.y-a.y),y:r.minY}));
 p=clipEdge(p,v=>v.y<=r.maxY+EPS,(a,b)=>({x:a.x+(b.x-a.x)*(r.maxY-a.y)/(b.y-a.y),y:r.maxY}));
 return p.filter((v,i)=>!i||Math.hypot(v.x-p[i-1].x,v.y-p[i-1].y)>EPS);
}
function centeredStart(min,max,size){const count=Math.max(1,Math.floor((max-min)/size));return min+((max-min)-count*size)/2;}

// Fusionne les fragments issus des triangles en contours de frontière.
// Les segments sont découpés aux sommets communs avant annulation des arêtes internes.
function mergeFragments(fragments){
 const Q=1e-5, key=p=>Math.round(p.x/Q)+","+Math.round(p.y/Q);
 const points=new Map();
 fragments.forEach(poly=>poly.forEach(p=>points.set(key(p),{x:Math.round(p.x/Q)*Q,y:Math.round(p.y/Q)*Q})));
 const vertices=[...points.values()];
 const raw=[];
 fragments.forEach(poly=>{
  for(let i=0;i<poly.length;i++){
   const a={x:Math.round(poly[i].x/Q)*Q,y:Math.round(poly[i].y/Q)*Q};
   const z=poly[(i+1)%poly.length],b={x:Math.round(z.x/Q)*Q,y:Math.round(z.y/Q)*Q};
   const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
   if(len2<=Q*Q)continue;
   const cuts=[{t:0,p:a},{t:1,p:b}];
   vertices.forEach(p=>{
    const t=((p.x-a.x)*dx+(p.y-a.y)*dy)/len2;
    if(t<=Q||t>=1-Q)return;
    const px=a.x+t*dx,py=a.y+t*dy;
    if(Math.hypot(p.x-px,p.y-py)<=Q*2)cuts.push({t,p});
   });
   cuts.sort((u,v)=>u.t-v.t);
   for(let j=0;j<cuts.length-1;j++){
    const u=cuts[j].p,v=cuts[j+1].p;
    if(key(u)!==key(v))raw.push({a:u,b:v});
   }
  }
 });
 const edges=new Map();
 raw.forEach(e=>{
  const ka=key(e.a),kb=key(e.b),reverse=kb+">"+ka,forward=ka+">"+kb;
  const opposite=edges.get(reverse)||0;
  if(opposite>0){if(opposite===1)edges.delete(reverse);else edges.set(reverse,opposite-1);}
  else edges.set(forward,(edges.get(forward)||0)+1);
 });
 const remaining=[];
 edges.forEach((count,k)=>{
  const [a,b]=k.split(">");
  for(let i=0;i<count;i++)remaining.push({a,b});
 });
 const outgoing=new Map();
 remaining.forEach((e,i)=>{
  if(!outgoing.has(e.a))outgoing.set(e.a,[]);
  outgoing.get(e.a).push(i);
 });
 const used=new Set(),rings=[];
 for(let start=0;start<remaining.length;start++){
  if(used.has(start))continue;
  const first=remaining[start],ring=[points.get(first.a)];
  let current=start,guard=0;
  while(guard++<=remaining.length+1){
   if(used.has(current))throw new Error("Fusion des contours T24 impossible : arête déjà parcourue.");
   used.add(current);
   const edge=remaining[current];ring.push(points.get(edge.b));
   if(edge.b===first.a)break;
   const candidates=(outgoing.get(edge.b)||[]).filter(i=>!used.has(i));
   if(!candidates.length)throw new Error("Fusion des contours T24 incomplète : contour ouvert.");
   if(candidates.length===1){current=candidates[0];continue;}
   const prev=points.get(edge.a),at=points.get(edge.b);
   const incoming=Math.atan2(at.y-prev.y,at.x-prev.x);
   candidates.sort((i,j)=>{
    const angle=e=>{const p=points.get(remaining[e].b);let d=Math.atan2(p.y-at.y,p.x-at.x)-incoming;while(d<0)d+=Math.PI*2;while(d>=Math.PI*2)d-=Math.PI*2;return d;};
    return angle(i)-angle(j);
   });
   current=candidates[0];
  }
  if(ring.length<4||key(ring[0])!==key(ring[ring.length-1]))throw new Error("Fusion des contours T24 : fermeture non vérifiée.");
  ring.pop();
  if(area(ring)>AREA_EPS)rings.push(ring);
 }
 if(used.size!==remaining.length)throw new Error("Fusion des contours T24 : fragments résiduels.");
 return rings;
}

function calculateModuleGrid(input,options){
 const G=geometry(),opts=options||{};
 if(!Array.isArray(input)||input.length<3)throw new Error("La pièce doit avoir au moins trois sommets.");
 if(input.length>MAX_VERTICES)throw new Error("Budget de calcul T24 dépassé : trop de sommets.");
 const room=input.map((p,i)=>({x:num(p.x,"X sommet "+(i+1)),y:num(p.y,"Y sommet "+(i+1))}));
 const check=G.analyzePolygon(room);if(!check.valid)throw new Error("Contour invalide : "+(check.errors||[]).join(" / "));
 const polygon=check.points.map(p=>({x:p.x,y:p.y}));
 const rot=num(opts.rotationDeg==null?0:opts.rotationDeg,"Orientation"),angle=(rot%360)*Math.PI/180,oIn=opts.originMm||polygon[0];
 const origin={x:num(oIn.x,"Origine X"),y:num(oIn.y,"Origine Y")};
 const w=num(opts.moduleWidthMm==null?MODULE:opts.moduleWidthMm,"Module largeur"),h=num(opts.moduleHeightMm==null?MODULE:opts.moduleHeightMm,"Module hauteur");
 const tileOrientation=String(opts.tileOrientation||(w===h?"square":"long-axis-x"));
 if(!["square","long-axis-x","long-axis-y"].includes(tileOrientation))throw new Error("Sens de dalle T24 invalide.");
 if(w<=0||h<=0)throw new Error("Dimensions de module positives requises.");
 if(tileOrientation==="square"&&Math.abs(w-h)>EPS)throw new Error("Le sens carré exige un module de dimensions identiques.");
 if(tileOrientation==="long-axis-x"&&w<=h)throw new Error("Le grand côté de la dalle doit être dans l’axe local X.");
 if(tileOrientation==="long-axis-y"&&h<=w)throw new Error("Le grand côté de la dalle doit être dans l’axe local Y.");
 const local=polygon.map(p=>rotate(p,origin,angle));
 if(local.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.y)))throw new Error("Coordonnées de trame non représentables.");
 const b=bounds(local);
 const sx=centeredStart(b.minX,b.maxX,w),sy=centeredStart(b.minY,b.maxY,h);
 const ix0=Math.floor((b.minX-sx)/w),ix1=Math.ceil((b.maxX-sx)/w)-1,iy0=Math.floor((b.minY-sy)/h),iy1=Math.ceil((b.maxY-sy)/h)-1;
 const columns=ix1-ix0+1,rows=iy1-iy0+1,candidateCells=columns*rows;
 if(![ix0,ix1,iy0,iy1,columns,rows].every(Number.isSafeInteger)||columns<=0||rows<=0||!Number.isSafeInteger(candidateCells)||candidateCells>MAX_CELLS||candidateCells*polygon.length>MAX_WORK)throw new Error("Budget de calcul T24 dépassé : réduire le périmètre ou choisir un module adapté.");
 if(!Number.isFinite(w*h)||w*h<=AREA_EPS)throw new Error("Surface de module non représentable.");
 const triangles=triangulate(local);
 const cells=[];let full=0,cut=0,cutArea=0;
 for(let y=iy0;y<=iy1;y++)for(let x=ix0;x<=ix1;x++){
  const r={minX:sx+x*w,minY:sy+y*h,maxX:sx+(x+1)*w,maxY:sy+(y+1)*h},fragments=[];let covered=0;
  for(const tri of triangles){
   const fragment=clipTriangleRect(tri,r),a=area(fragment);
   if(a>AREA_EPS){covered+=a;fragments.push(fragment);}
  }
  if(covered<=AREA_EPS)continue;
  const cellArea=w*h,isFull=Math.abs(covered-cellArea)<=Math.max(AREA_EPS,cellArea*1e-8);
  const fragmentsWorld=fragments.map(poly=>poly.map(p=>unrotate(p,origin,angle)));
  const mergedLocal=mergeFragments(fragments);
  const mergedArea=mergedLocal.reduce((s,ring)=>s+area(ring),0);
  if(Math.abs(mergedArea-covered)>Math.max(1,covered*1e-7))throw new Error("Contrôle de fusion des contours T24 échoué.");
  const cutShapesWorld=mergedLocal.map(ring=>ring.map(p=>unrotate(p,origin,angle)));
  cells.push({id:"T24-CELL-"+(cells.length+1),column:x,row:y,status:isFull?"full":"cut",
   moduleWidthMm:w,moduleHeightMm:h,coveredAreaMm2:Math.min(covered,cellArea),
   cutAreaMm2:isFull?0:Math.max(0,cellArea-covered),
   localBounds:r,fragmentsWorld,cutShapesWorld,
   cornersWorld:[{x:r.minX,y:r.minY},{x:r.maxX,y:r.minY},{x:r.maxX,y:r.maxY},{x:r.minX,y:r.maxY}].map(p=>unrotate(p,origin,angle))});
  if(isFull)full++;else{cut++;cutArea+=Math.max(0,cellArea-covered);}
 }
 const roomArea=area(local),coveredArea=cells.reduce((s,c)=>s+c.coveredAreaMm2,0);
 if(![roomArea,coveredArea,cutArea].every(Number.isFinite)||Math.abs(roomArea-check.areaMm2)>Math.max(AREA_EPS,check.areaMm2*1e-7)||Math.abs(check.areaMm2-coveredArea)>Math.max(AREA_EPS,check.areaMm2*1e-7))throw new Error("Contrôle de surface du calepinage échoué : relancer avec un contour vérifié.");
 return{system:"T24",version:VERSION,unit:"mm",rotationDeg:rot,originMm:origin,module:{widthMm:w,heightMm:h,tileOrientation,longAxis:tileOrientation==="long-axis-y"?"local-y":tileOrientation==="long-axis-x"?"local-x":"both"},
  grid:{startXLocalMm:sx,startYLocalMm:sy},boundsLocalMm:b,
  quantities:{modulePositions:cells.length,fullModules:full,cutModules:cut,roomAreaMm2:roomArea,coveredAreaMm2:coveredArea,outsideRoomAreaMm2:cutArea,intersectionFragmentsAvailable:true,exactCutShapesAvailable:true},
  cells,validation:{roomContour:"valid",triangulation:"valid",moduleIntersection:"validated_by_area",manufacturerRules:"pending",hangerLayout:"not_calculated",anchors:"not_calculated",loads:"not_calculated",perimeterTrim:"not_calculated",profileCutList:"not_calculated"},
  warnings:["Les contours de chaque cellule sont fusionnés et contrôlés par conservation de surface ; les formes multiples sont conservées en contours séparés.","Le calepinage de modules ne constitue pas un plan d'ossature ni une validation de charge fabricant."]};
}
const SPACING_KEYS=["mainRunnerSpacingMm","crossTee1200SpacingMm","crossTee600SpacingMm","hangerMaxSpacingMm","hangerFirstDistanceMm","perimeterFixingSpacingMm"];
function createManufacturerProfile(input){
 const p=input||{},optional=k=>p[k]==null?null:num(p[k],k),tw=optional("tileWidthMm"),th=optional("tileHeightMm");
 const profile={id:String(p.id||""),manufacturer:String(p.manufacturer||""),productLine:String(p.productLine||""),system:"T24",
  tileWidthMm:tw==null?MODULE:tw,tileHeightMm:th==null?MODULE:th,
  mainRunnerSpacingMm:optional("mainRunnerSpacingMm"),crossTee1200SpacingMm:optional("crossTee1200SpacingMm"),crossTee600SpacingMm:optional("crossTee600SpacingMm"),
  hangerMaxSpacingMm:optional("hangerMaxSpacingMm"),hangerFirstDistanceMm:optional("hangerFirstDistanceMm"),perimeterFixingSpacingMm:optional("perimeterFixingSpacingMm"),
  sourceReference:String(p.sourceReference||""),sourceDate:String(p.sourceDate||""),validated:p.validated===true};
 if(profile.tileWidthMm<=0||profile.tileHeightMm<=0)throw new Error("Format de dalle invalide.");
 for(const k of SPACING_KEYS)if(profile[k]!==null&&profile[k]<=0)throw new Error("Espacement fabricant non positif : "+k);
 return profile;
}
function validateManufacturerProfile(p){
 if(!p||p.system!=="T24")throw new Error("Profil fabricant T24 requis.");
 const keys=["manufacturer","productLine","mainRunnerSpacingMm","crossTee1200SpacingMm","crossTee600SpacingMm","hangerMaxSpacingMm","hangerFirstDistanceMm","perimeterFixingSpacingMm","sourceReference"];
 const missing=keys.filter(k=>p[k]===null||p[k]===undefined||p[k]==="");
 const invalid=SPACING_KEYS.filter(k=>p[k]!=null&&(!Number.isFinite(p[k])||p[k]<=0));
 for(const k of ["manufacturer","productLine","sourceReference"])if(typeof p[k]!=="string"||!p[k].trim())invalid.push(k);
 for(const k of ["tileWidthMm","tileHeightMm"])if(!Number.isFinite(p[k])||p[k]<=0)invalid.push(k);
 return{valid:missing.length===0&&invalid.length===0&&p.validated===true,missing,invalid,requiresSourceValidation:p.validated!==true};
}
global.NOVA_CEILING_T24={version:VERSION,system:"T24",nominal:{moduleMm:MODULE,crossTeeLengthsMm:[1200,600]},calculateModuleGrid,createManufacturerProfile,validateManufacturerProfile};
console.info("NOVA CEILING T24 "+VERSION+" chargé.");
})(window);
