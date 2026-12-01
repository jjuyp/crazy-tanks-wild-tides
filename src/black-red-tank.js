import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

// Code-built 3D interpretation of the accepted image_gen concept, NOT a Tripo export.
export const BLACK_RED_SOURCE='Procedural Three.js by Codex, based on image_gen black/red/gold design-reference-v1.png';
const material=(color,roughness,metalness)=>new T.MeshStandardMaterial({color,roughness,metalness});
const paint={black:material(0x16181e,.38,.38),red:material(0xa71930,.32,.27),gold:material(0xcba556,.25,.78),rubber:material(0x17191c,.84,.03),wheel:material(0x292d34,.48,.5),bore:material(0x05070a,.9,.04)};
const shapes={box:new RoundedBoxGeometry(1,1,1,3,.15),cylinder:new T.CylinderGeometry(1,1,1,24),sphere:new T.SphereGeometry(1,24,16)};
const plate=new T.BoxGeometry(1,1,1);
const fastener=new T.CylinderGeometry(1,1,1,6);
const gunTip=new T.RingGeometry(.72,1,24).rotateY(Math.PI/2);
const lamp=new T.MeshStandardMaterial({color:0xffdeb0,emissive:0xffb857,emissiveIntensity:.43,roughness:.26});
function part(parent,g,m,x,y,z,sx,sy=sx,sz=sx){const mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);mesh.scale.set(sx,sy,sz);mesh.castShadow=true;mesh.receiveShadow=true;parent.add(mesh);return mesh;}
function box(parent,m,x,y,z,sx,sy,sz){return part(parent,shapes.box,m,x,y,z,sx,sy,sz);}
function cylinder(parent,m,x,y,z,r,length,axis='y'){const o=part(parent,shapes.cylinder,m,x,y,z,r,length,r);if(axis==='x')o.rotation.z=-Math.PI/2;if(axis==='z')o.rotation.x=Math.PI/2;return o;}
function merge(root){root.updateMatrixWorld(true);const inverse=root.matrixWorld.clone().invert(),buckets=new Map();for(const o of [...root.children]){if(!o.isMesh)continue;const copy=o.geometry.clone(),g=copy.index?copy.toNonIndexed():copy;if(g!==copy)copy.dispose();g.applyMatrix4(inverse.clone().multiply(o.matrixWorld));if(!buckets.has(o.material))buckets.set(o.material,[]);buckets.get(o.material).push(g);o.removeFromParent();}for(const[m,list]of buckets){const geometry=mergeGeometries(list,false);list.forEach(g=>g.dispose());const mesh=new T.Mesh(geometry,m);mesh.castShadow=true;mesh.receiveShadow=true;root.add(mesh);}}
function roundedPath(path,x,y,w,h,r){path.moveTo(x+r,y);path.lineTo(x+w-r,y);path.quadraticCurveTo(x+w,y,x+w,y+r);path.lineTo(x+w,y+h-r);path.quadraticCurveTo(x+w,y+h,x+w-r,y+h);path.lineTo(x+r,y+h);path.quadraticCurveTo(x,y+h,x,y+h-r);path.lineTo(x,y+r);path.quadraticCurveTo(x,y,x+r,y);}
function trackGeometry(){const shape=new T.Shape();roundedPath(shape,-4.4,-1.7,8.8,2.8,1.25);const hole=new T.Path();roundedPath(hole,-3.5,-1.03,7,1.46,.66);shape.holes.push(hole);const g=new T.ExtrudeGeometry(shape,{depth:1.25,bevelEnabled:true,bevelSize:.06,bevelThickness:.06,bevelSegments:1,curveSegments:8,steps:1});g.translate(0,0,-.625);return g;}
let prototype;
export function createBlackRedTank(){if(prototype){const root=prototype.clone(true);return{root,body:root.getObjectByName('jade-body'),turret:root.getObjectByName('jade-turret'),barrel:root.getObjectByName('jade-cannon')};}
 const root=new T.Group(),body=new T.Group(),turret=new T.Group(),barrel=new T.Group();root.name='onyx-black-red-gold';root.userData.source=BLACK_RED_SOURCE;body.name='jade-body';turret.name='jade-turret';barrel.name='jade-cannon';root.add(body,turret);turret.position.y=2.3;turret.add(barrel);
 const track=trackGeometry();for(const side of [-1,1]){part(body,track,paint.rubber,0,0,side*3,1);for(let i=0;i<5;i++){const x=-2.8+i*1.4;cylinder(body,paint.wheel,x,-.3,side*3.12,.92,1.25,'z');cylinder(body,paint.black,x,-.3,side*3.81,.7,.12,'z');cylinder(body,paint.gold,x,-.3,side*3.9,.22,.13,'z');}
  for(let i=0;i<30;i++){const a=i/30*Math.PI*2,x=Math.cos(a)*3.15+Math.sign(Math.cos(a))*.9,y=-.3+Math.sin(a)*1.4;const tread=box(body,paint.wheel,x,y,side*3,.33,.19,1.33);tread.rotation.z=Math.atan2(1.4*Math.cos(a),-3.15*Math.sin(a));}
  box(body,paint.black,0,.85,side*3,9.05,.7,1.86);for(const x of [-2.9,0,2.9]){box(body,paint.gold,x,1.14,side*3,2.65,.57,1.8);box(body,paint.red,x,1.2,side*3,2.49,.55,1.64);}
  box(body,paint.gold,-.2,1.45,side*2.85,4.75,1.03,.18);box(body,paint.red,-.2,1.45,side*2.96,4.58,.86,.11);
  for(const x of [-3.72,-2.07,-.82,.82,2.07,3.72]){
    part(body,fastener,paint.black,x,1.48,side*3.58,.105,.11,.105);
  }
  for(const x of [-3.1,-2.74,-2.38,-2.02,-1.66]){
    part(body,plate,paint.wheel,x,1.95,side*1.48,.19,.15,1.34);
    part(body,plate,paint.bore,x+.10,2.025,side*1.48,.065,.035,1.28);
  }
 }
 box(body,paint.black,0,.85,0,8.05,2.05,5.68);const nose=box(body,paint.black,3.2,1.12,0,1.7,1.7,5.5);nose.rotation.z=-.2;
 box(body,paint.gold,4.0,1.0,0,.23,1.68,4.6);box(body,paint.red,4.13,1.0,0,.11,1.5,4.42);
 for(const z of [-1.5,1.5]){box(body,paint.gold,1.8,1.92,z,2.45,.18,1.35);box(body,paint.red,1.8,2.03,z,2.28,.1,1.18);}
 for(const z of [-2.1,2.1]){
  box(body,paint.black,3.87,1.6,z,.32,.48,.57);
  box(body,paint.gold,4.06,1.6,z,.1,.26,.34);
  part(body,plate,lamp,4.125,1.61,z,.065,.145,.245);
  box(body,paint.black,4.13,.42,z,.35,.33,.44);
  box(body,paint.wheel,4.3,.42,z,.18,.23,.36);
 }
 cylinder(body,paint.black,-.5,1.94,0,2.05,.28);cylinder(body,paint.gold,-.5,2.1,0,1.93,.09);
 box(turret,paint.black,-.3,.12,0,4.65,2.15,4.15);
 for(const side of [-1,1]){
  box(turret,paint.gold,-.3,.18,side*2.08,3.55,1.65,.2);
  box(turret,paint.red,-.3,.18,side*2.2,3.36,1.47,.12);
  for(const x of [-1.65,1.04]){
    const bolt=part(turret,fastener,paint.gold,x,.55,side*2.28,.12,.10,.12);
    bolt.rotation.x=Math.PI/2;
  }
  for(const x of [-1.25,-.9,-.55]){
    const slot=part(turret,plate,paint.black,x,-.05,side*2.28,.12,.62,.10);
    slot.rotation.z=.46;
  }
 }
 box(turret,paint.gold,-2.62,.15,0,.2,1.46,2.8);box(turret,paint.red,-2.75,.15,0,.11,1.28,2.62);
 cylinder(turret,paint.gold,-.6,1.24,0,1.06,.1);cylinder(turret,paint.black,-.6,1.32,0,.96,.1);cylinder(turret,paint.red,-.6,1.38,0,.74,.04);
 box(turret,paint.wheel,1.16,1.31,.72,.82,.33,.8);
 box(turret,paint.gold,1.50,1.36,.72,.16,.32,.77);
 part(turret,plate,lamp,1.595,1.36,.72,.045,.13,.57);
 box(turret,paint.wheel,-1.98,1.22,-1.44,.53,.23,.64);
 const aerial=cylinder(turret,paint.wheel,-1.97,1.72,-1.44,.065,.94);
 aerial.rotation.z=.14;
 part(turret,shapes.sphere,paint.gold,-2.035,2.205,-1.44,.105);
 // Barrel pivot and final muzzle stay identical to World.muzzle(): x=6.22, base y=2.3.
 part(barrel,shapes.sphere,paint.black,.8,0,0,1.25,1.02,1.1);cylinder(barrel,paint.gold,1.8,0,0,.97,.12,'x');cylinder(barrel,paint.red,2.4,0,0,.88,1.05,'x');cylinder(barrel,paint.black,4.26,0,0,.58,3.30,'x');for(const x of [2.98,5.36])cylinder(barrel,paint.gold,x,0,0,.65,.11,'x');
 cylinder(barrel,paint.bore,5.92,0,0,.51,.11,'x');
 const brake=new T.CylinderGeometry(.70,.70,.64,12,1,true).rotateZ(-Math.PI/2);
 const lining=new T.CylinderGeometry(.505,.505,.49,24,1,true).rotateZ(Math.PI/2);
 part(barrel,brake,paint.wheel,5.9,0,0,1);
 part(barrel,lining,paint.bore,5.98,0,0,1);
 part(barrel,gunTip,paint.gold,6.22,0,0,.7);
 for(const z of [-.665,.665]){
  for(const x of [5.73,5.98])part(barrel,plate,paint.bore,x,0,z,.15,.24,.055);
 }
 merge(body);merge(turret);merge(barrel);prototype=root;return createBlackRedTank();
}
