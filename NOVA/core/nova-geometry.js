
/* ============================================================
   NOVA BTP — MOTEUR GÉOMÉTRIQUE 2D
   VERSION 0.1.0
   Unité interne : millimètre
   ============================================================ */

(function (global) {
"use strict";

const EPSILON = 0.001;

function num(v, label) {
    const n = Number(v);
    if (!Number.isFinite(n)) {
        throw new Error((label || "Valeur") + " invalide.");
    }
    return n;
}

function point(x, y, id) {
    return {
        id: id == null ? null : String(id),
        x: num(x, "Coordonnée X"),
        y: num(y, "Coordonnée Y")
    };
}

function distance(a, b) {
    return Math.hypot(b.x-a.x, b.y-a.y);
}

function cross(a,b,c) {
    return (b.x-a.x)*(c.y-a.y) -
           (b.y-a.y)*(c.x-a.x);
}

function signedArea(points) {
    let sum = 0;
    for(let i=0;i<points.length;i++){
        const a=points[i];
        const b=points[(i+1)%points.length];
        sum+=a.x*b.y-b.x*a.y;
    }
    return sum/2;
}

function orientation(a,b,c) {
    const v=cross(a,b,c);
    if(Math.abs(v)<=EPSILON)return 0;
    return v>0?1:-1;
}

function onSegment(a,b,p) {
    return Math.abs(cross(a,b,p))<=EPSILON &&
        p.x>=Math.min(a.x,b.x)-EPSILON &&
        p.x<=Math.max(a.x,b.x)+EPSILON &&
        p.y>=Math.min(a.y,b.y)-EPSILON &&
        p.y<=Math.max(a.y,b.y)+EPSILON;
}

function segmentsIntersect(a,b,c,d) {
    const o1=orientation(a,b,c);
    const o2=orientation(a,b,d);
    const o3=orientation(c,d,a);
    const o4=orientation(c,d,b);

    if(o1!==o2 && o3!==o4)return true;
    if(o1===0 && onSegment(a,b,c))return true;
    if(o2===0 && onSegment(a,b,d))return true;
    if(o3===0 && onSegment(c,d,a))return true;
    if(o4===0 && onSegment(c,d,b))return true;
    return false;
}

function normalizePoints(input) {
    if(!Array.isArray(input)){
        throw new Error("Liste de points invalide.");
    }

    const points=input.map((p,i)=>{
        if(!p || typeof p!=="object"){
            throw new Error("Point invalide : "+(i+1));
        }
        return point(p.x,p.y,p.id==null?i+1:p.id);
    });

    if(points.length>1 &&
       distance(points[0],points[points.length-1])<=EPSILON){
        points.pop();
    }

    return points;
}

function validatePolygon(input) {
    const points=normalizePoints(input);
    const errors=[];
    const warnings=[];

    if(points.length<3){
        errors.push("Trois sommets distincts minimum.");
        return {valid:false,errors,warnings,points};
    }

    for(let i=0;i<points.length;i++){
        const next=points[(i+1)%points.length];

        if(distance(points[i],next)<=EPSILON){
            errors.push("Segment nul au sommet "+(i+1)+".");
        }
    }

    for(let i=0;i<points.length;i++){
        for(let j=i+1;j<points.length;j++){
            const adjacent=j===i+1 ||
                (i===0 && j===points.length-1);

            if(!adjacent &&
               distance(points[i],points[j])<=EPSILON){
                errors.push("Sommets non consécutifs confondus.");
            }
        }
    }

    for(let i=0;i<points.length;i++){
        const a=points[i];
        const b=points[(i+1)%points.length];

        for(let j=i+1;j<points.length;j++){
            const adjacent=j===(i+1)%points.length ||
                (j+1)%points.length===i;

            if(adjacent)continue;

            const c=points[j];
            const d=points[(j+1)%points.length];

            if(segmentsIntersect(a,b,c,d)){
                errors.push(
                    "Croisement ou contact entre segments "+
                    (i+1)+" et "+(j+1)+"."
                );
            }
        }
    }

    const area=signedArea(points);

    if(Math.abs(area)<=EPSILON){
        errors.push("Surface nulle ou contour dégénéré.");
    }

    if(errors.length===0){
        for(let i=0;i<points.length;i++){
            const prev=points[(i-1+points.length)%points.length];
            const curr=points[i];
            const next=points[(i+1)%points.length];

            if(Math.abs(cross(prev,curr,next))<=EPSILON){
                warnings.push(
                    "Alignement à vérifier au sommet "+(i+1)+"."
                );
            }
        }
    }

    return {
        valid:errors.length===0,
        errors,
        warnings,
        points,
        orientation:area>0?"anti-horaire":"horaire"
    };
}

function analyzePolygon(input) {
    const validation=validatePolygon(input);

    if(!validation.valid){
        return validation;
    }

    const points=validation.points;
    let perimeter=0;
    let minX=Infinity,minY=Infinity;
    let maxX=-Infinity,maxY=-Infinity;
    const segments=[];

    for(let i=0;i<points.length;i++){
        const a=points[i];
        const b=points[(i+1)%points.length];
        const length=distance(a,b);

        perimeter+=length;

        minX=Math.min(minX,a.x);
        minY=Math.min(minY,a.y);
        maxX=Math.max(maxX,a.x);
        maxY=Math.max(maxY,a.y);

        segments.push({
            index:i+1,
            from:a.id,
            to:b.id,
            lengthMm:length,
            lengthRoundedMm:Math.round(length*1000)/1000,
            dxMm:b.x-a.x,
            dyMm:b.y-a.y
        });
    }

    const area=Math.abs(signedArea(points));

    return {
        valid:true,
        errors:[],
        warnings:validation.warnings,
        points,
        orientation:validation.orientation,
        vertexCount:points.length,
        areaMm2:area,
        areaM2:area/1000000,
        perimeterMm:perimeter,
        perimeterM:perimeter/1000,
        bounds:{
            minX,minY,maxX,maxY,
            widthMm:maxX-minX,
            heightMm:maxY-minY
        },
        segments
    };
}

function pointInPolygon(p,polygon) {
    const points=normalizePoints(polygon);
    const test=point(p.x,p.y);
    let inside=false;

    for(let i=0,j=points.length-1;i<points.length;j=i++){
        const a=points[i];
        const b=points[j];

        if(onSegment(a,b,test))return "bord";

        const crosses=((a.y>test.y)!==(b.y>test.y)) &&
            (test.x<(b.x-a.x)*(test.y-a.y)/(b.y-a.y)+a.x);

        if(crosses)inside=!inside;
    }

    return inside?"intérieur":"extérieur";
}

function calibrateSegment(a,b,realLengthMm) {
    const p1=point(a.x,a.y);
    const p2=point(b.x,b.y);
    const real=num(realLengthMm,"Cote réelle");

    if(real<=0){
        throw new Error("La cote doit être positive.");
    }

    const measured=distance(p1,p2);

    if(measured<=EPSILON){
        throw new Error("Segment trop court pour calibrer.");
    }

    return {
        measuredDrawingUnits:measured,
        realLengthMm:real,
        scaleMmPerDrawingUnit:real/measured
    };
}

function applyScale(input,scaleMmPerUnit,originInput) {
    const scale=num(scaleMmPerUnit,"Échelle");

    if(scale<=0){
        throw new Error("Échelle invalide.");
    }

    const origin=originInput?
        point(originInput.x,originInput.y):
        point(0,0);

    return normalizePoints(input).map((p,i)=>({
        id:p.id==null?String(i+1):p.id,
        x:(p.x-origin.x)*scale,
        y:(p.y-origin.y)*scale
    }));
}

function solveRectangle(lengthMm,widthMm) {
    const length=num(lengthMm,"Longueur");
    const width=num(widthMm,"Largeur");

    if(length<=0 || width<=0){
        throw new Error("Dimensions invalides.");
    }

    return analyzePolygon([
        {id:"A",x:0,y:0},
        {id:"B",x:length,y:0},
        {id:"C",x:length,y:width},
        {id:"D",x:0,y:width}
    ]);
}

global.NOVA_GEOMETRY={
    version:"0.1.0",
    units:"mm",
    point,
    distance,
    validatePolygon,
    analyzePolygon,
    pointInPolygon,
    calibrateSegment,
    applyScale,
    solveRectangle
};

console.info("NOVA GEOMETRY 0.1.0 chargé.");

})(window);

