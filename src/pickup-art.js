import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

const box = new RoundedBoxGeometry(1, 1, 1, 1, .08);
const disk = new T.CylinderGeometry(1, 1, 1, 24).rotateX(Math.PI / 2);
const pin = new T.CylinderGeometry(1, 1, 1, 6).rotateX(Math.PI / 2);
const shell = new T.LatheGeometry([
  new T.Vector2(0, -.56), new T.Vector2(.25, -.56), new T.Vector2(.25, -.44),
  new T.Vector2(.20, -.44), new T.Vector2(.20, .15), new T.Vector2(.18, .25),
  new T.Vector2(.11, .45), new T.Vector2(0, .59),
], 10);
const dark = new T.MeshStandardMaterial({color:0x17242a, roughness:.57, metalness:.35});
const enamel = new T.MeshStandardMaterial({color:0xf4e3bc, roughness:.38, metalness:.45});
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
const diamond = silhouette([[0,-1],[.65,0],[0,1],[-.65,0]]);

const coinReeding=Array.from({length:12},(_,index)=>{
  const angle=index*Math.PI/6;
  return ['through',box,Math.cos(angle)*.80,Math.sin(angle)*.80,.24,.14,.052,.085,angle];
});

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
    ['base',disk,0,0,0,.97,.97,.34],
    ['body',disk,0,0,0,.91,.91,.44],
    ['base',disk,0,0,0,.70,.70,.48],
    ['body',disk,0,0,0,.63,.63,.51],
    ['through',diamond,0,0,.29,.48,.55,.46],
    ['through',box,0,0,.34,.047,.78,.07,Math.PI*.25],
    ...coinReeding,
  ],
  repair:[
    ['base',box,0,-.1,0,1.85,1.35,.61],
    ['body',box,0,-.1,0,1.68,1.19,.71],
    ['base',box,0,.76,0,.83,.16,.35],
    ...[-.35,.35].map(x=>['base',box,x,.61,0,.16,.26,.35]),
    ...[-.70,.70].flatMap(x=>[-.47,.31].map(y=>['through',pin,x,y,.38,.085,.085,.13])),
    ['through',cross,0,-.1,.46,.88,.88,.53],
  ],
  shield:[
    ['base',shield,0,0,0,1.2,1.2,2.8],
    ['body',shield,0,0,0,1.03,1.03,3.2],
    ['through',shield,0,.035,.39,.53,.53,.65],
    ...[-.50,.50].map(x=>['through',pin,x,.42,.34,.078,.078,.14]),
  ],
  armor:[
    ['base',plate,0,.24,0,1.13,1,2.4],
    ['body',plate,0,.24,0,1,1,2.8],
    ['base',plate,0,-.32,0,1.17,.9,3],
    ['body',plate,0,-.32,0,1,.73,3.4],
    ...[-.59,.59].flatMap(x=>[.47,-.33].map(y=>['through',pin,x,y,.35,.115,.115,.16])),
    ['through',box,0,.27,.43,.58,.079,.11,.16],
    ['through',box,0,-.32,.43,.48,.071,.11,.16],
  ],
  speed:[
    ['base',chevron,0,.42,0,1.16,.86,2.8],
    ['base',chevron,0,-.42,0,1.16,.86,2.8],
    ['body',chevron,0,.42,0,1,.71,3.3],
    ['body',chevron,0,-.42,0,1,.71,3.3],
    ['through',chevron,0,.46,.38,.68,.40,.62],
    ['through',chevron,0,-.37,.38,.65,.34,.56],
  ],
  power:[
    ['base',lightning,0,0,0,1.12,1.12,2.5],
    ['body',lightning,0,0,0,.96,.99,3],
    ['through',lightning,0,-.015,.40,.51,.66,.52],
    ['through',pin,-.36,.39,.33,.102,.102,.16],
    ['through',pin,.30,-.21,.33,.102,.102,.16],
  ],
  ammo:[
    ['base',box,0,-.43,0,1.91,.8,.68],
    ['body',box,0,-.42,0,1.74,.62,.76],
    ['base',box,0,-.31,0,1.94,.17,.81],
    ...[-.54,0,.54].map((x,i)=>['detail',shell,x,.28+i%2*.18,0,1.04,1.10,1.04,i===0?.16:i===2?-.16:0]),
    ...[-.49,0,.49].map(x=>['through',pin,x,-.5,.44,.10,.10,.13]),
    ['through',box,0,-.27,.45,1.55,.093,.075],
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
