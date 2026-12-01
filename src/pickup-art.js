import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const box = new RoundedBoxGeometry(1, 1, 1, 1, .08);
const disk = new T.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI / 2);
const shell = new T.LatheGeometry([
  new T.Vector2(0, -.5), new T.Vector2(.2, -.5), new T.Vector2(.2, .24),
  new T.Vector2(.14, .4), new T.Vector2(0, .52),
], 10);
const dark = new T.MeshStandardMaterial({color:0x222831, roughness:.51, metalness:.36});
const enamel = new T.MeshStandardMaterial({color:0xfff3e1, roughness:.31, metalness:.12});
const set = {};

function silhouette(points) {
  const shape = new T.Shape(points.map(([x,y]) => new T.Vector2(x,y)));
  return new T.ExtrudeGeometry(shape,{depth:.12, bevelEnabled:true, bevelSize:.045, bevelThickness:.04, bevelSegments:1, steps:1}).translate(0,0,-.06);
}

const shield = silhouette([[-.78,.6],[-.61,-.24],[-.39,-.59],[0,-.84],[.39,-.59],[.61,-.24],[.78,.6],[0,.82]]);
const plate = silhouette([[-.81,.44],[-.81,-.38],[-.47,-.61],[.47,-.61],[.81,-.38],[.81,.44],[.48,.67],[-.48,.67]]);
const chevron = silhouette([[-.85,-.28],[-.85,.14],[0,.65],[.85,.14],[.85,-.28],[0,.14]]);
const lightning = silhouette([[-.11,.94],[-.72,-.07],[-.13,-.07],[-.39,-.92],[.73,.31],[.12,.27],[.48,.94]]);
const cross = silhouette([[-.17,.53],[-.17,.17],[-.53,.17],[-.53,-.17],[-.17,-.17],[-.17,-.53],[.17,-.53],[.17,-.17],[.53,-.17],[.53,.17],[.17,.17],[.17,.53]]);

function medallion(parts) {
  const transform=new T.Object3D();
  return parts.flatMap(([role,geometry,x,y,z,w,h,d,angle=0])=>{
    const front=role==='through'?[1,-1]:[1];
    return front.map(side=>{
      transform.position.set(x,y,z*side);
      transform.scale.set(w,h,d);
      transform.rotation.set(0,0,angle);
      transform.updateMatrix();
      const copy=geometry.index?geometry.toNonIndexed():geometry.clone();
      return {role:role==='through'?'detail':role,geometry:copy.applyMatrix4(transform.matrix)};
    });
  });
}

function assemble(parts) {
  const instances=medallion(parts);
  return ['base','body','detail'].map(role=>{
    const geometries=instances.filter(part=>part.role===role).map(part=>part.geometry);
    if(!geometries.length)return null;
    const mesh=mergeGeometries(geometries);
    geometries.forEach(geometry=>geometry.dispose());
    return mesh;
  });
}

const parts = {
  coin:[
    ['base',disk,0,0,0,.97,.97,.3],
    ['body',disk,0,0,0,.88,.88,.38],
    ['base',disk,0,0,0,.71,.71,.41],
    ['body',disk,0,0,0,.66,.66,.46],
    ['through',disk,0,0,.27,.25,.25,.09],
    ['through',box,0,0,.32,.09,.98,.08,Math.PI*.25],
  ],
  repair:[
    ['base',box,0,-.1,0,1.85,1.35,.61],
    ['body',box,0,-.1,0,1.68,1.19,.71],
    ['detail',box,0,.72,0,.71,.2,.39],
    ['base',box,0,.62,0,.32,.23,.41],
    ['through',cross,0,-.1,.39,.86,.86,.42],
  ],
  shield:[
    ['base',shield,0,0,0,1.2,1.2,2.8],
    ['body',shield,0,0,0,1.03,1.03,3.2],
    ['through',shield,0,.045,.34,.48,.48,.63],
  ],
  armor:[
    ['base',plate,0,.24,0,1.13,1,2.4],
    ['body',plate,0,.24,0,1,1,2.8],
    ['base',plate,0,-.32,0,1.17,.9,3],
    ['body',plate,0,-.32,0,1,.73,3.4],
    ...[-.59,.59].flatMap(x=>[.47,-.33].map(y=>['through',disk,x,y,.28,.1,.1,.13])),
  ],
  speed:[
    ['base',chevron,0,.42,0,1.16,.86,2.8],
    ['base',chevron,0,-.42,0,1.16,.86,2.8],
    ['body',chevron,0,.42,0,1,.71,3.3],
    ['body',chevron,0,-.42,0,1,.71,3.3],
    ['through',chevron,0,.42,.34,.63,.34,.55],
  ],
  power:[
    ['base',lightning,0,0,0,1.12,1.12,2.5],
    ['body',lightning,0,0,0,.96,.99,3],
    ['through',lightning,0,-.015,.33,.52,.64,.46],
  ],
  ammo:[
    ['base',box,0,-.43,0,1.91,.8,.68],
    ['body',box,0,-.42,0,1.74,.62,.76],
    ['base',box,0,-.31,0,1.94,.17,.81],
    ...[-.55,0,.55].map((x,i)=>['detail',shell,x,.34+i%2*.18,0,1,1.06,1,i===0?.15:i===2?-.15:0]),
    ...[-.49,0,.49].map(x=>['through',box,x,-.53,.39,.16,.22,.09]),
  ],
};

export function pickupArt(kind, color) {
  if(!set[kind])set[kind]=assemble(parts[kind]??parts.ammo);
  const group=new T.Group();
  set[kind].forEach((geometry,i)=>{
    if(geometry)group.add(new T.Mesh(geometry,[dark,color,enamel][i]));
  });
  return group;
}
