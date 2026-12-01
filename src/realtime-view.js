import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {createBlackRedTank} from './black-red-tank.js';
import {ARENAS,LEVELS,PALM_GROVES,WEAPONS} from './realtime-data.js';
import {PICKUPS} from './realtime-world.js';
import {pickupArt} from './pickup-art.js';

const PALETTE={
  easy:{sand:0xbfa472,earth:0x786749,route:0x927252,sea:0x096576,foam:0xc7eee1,mist:0x9ec3c8,zenith:0x3675a0,roof:0xad7252,signal:0xffb875},
  normal:{sand:0x82715a,earth:0x51443c,route:0x494044,sea:0x205765,foam:0x94bdb4,mist:0xa7aea7,zenith:0x586c7c,roof:0x935237,signal:0xff9651},
  hard:{sand:0x5c5b77,earth:0x343b51,route:0x33394d,sea:0x1c3151,foam:0x789ec3,mist:0x7888a9,zenith:0x242e50,roof:0x424c65,signal:0x89adff},
  custom:{sand:0x9fa887,earth:0x4b5b61,route:0x5c675d,sea:0x0b6c70,foam:0xaeedd8,mist:0x8fbfb9,zenith:0x387e89,roof:0x597c72,signal:0x83e5ce},
  patrol:{sand:0xa99b78,earth:0x514849,route:0x706354,sea:0x0b5b65,foam:0xc3ecdb,mist:0x9fbfc1,zenith:0x386d94,roof:0x607d72,signal:0xe2b86d},
};
const MAP_ART={easy:0,normal:1,hard:2,custom:3,patrol:4};
const MAP_LIGHTS=[
  {fill:0xcde9ff,bounce:0x7d7060,key:0xffd19b,ambient:1.29,sun:3.42,fog:.0045,keyHeight:54},
  {fill:0xbacdd6,bounce:0x60504d,key:0xffad76,ambient:1.24,sun:3.36,fog:.0054,keyHeight:43},
  {fill:0x97a9dd,bounce:0x46465d,key:0xddd3ff,ambient:1.38,sun:2.83,fog:.0061,keyHeight:64},
  {fill:0xbeedf1,bounce:0x526c64,key:0xffe3bc,ambient:1.31,sun:3.23,fog:.0047,keyHeight:52},
  {fill:0xcce5e7,bounce:0x766753,key:0xffcb91,ambient:1.29,sun:3.43,fog:.0047,keyHeight:48},
];
const standard=(color,roughness=.74,metalness=.12)=>new T.MeshStandardMaterial({color,roughness,metalness});
const geo={
  box:new RoundedBoxGeometry(1,1,1,1,.085),block:new T.BoxGeometry(),
  cylinder:new T.CylinderGeometry(1,1,1,18),lowCylinder:new T.CylinderGeometry(1,1,1,9),
  stone:new T.DodecahedronGeometry(1),wedge:new T.ConeGeometry(1,1,5),diamond:new T.OctahedronGeometry(1),
  sphere:new T.SphereGeometry(1,16,10),ring:new T.RingGeometry(.89,1,40),
};
const shared={
  concrete:standard(0x9c9e94),black:standard(0x242b31),rim:standard(0x606266,.47,.64),
  line:standard(0xa68f64),hatch:standard(0x323840),brass:standard(0xd6ad63,.35,.58),
  leaf:standard(0x466b48),leafLit:standard(0x799350),trunk:standard(0x6d553d),
  wheel:standard(0x282c33),enemy1:standard(0xa56d3b,.39,.36),enemy2:standard(0x587d98,.34,.43),enemy3:standard(0x935568,.46,.34),
  steel:standard(0xa8a8a1,.34,.63),primer:standard(0x454756,.55,.3),
  friendly:new T.MeshStandardMaterial({color:0x82c9d7,emissive:0x21404a,emissiveIntensity:.55,roughness:.38,metalness:.28}),
  hostile:new T.MeshStandardMaterial({color:0xc48463,emissive:0x62321c,emissiveIntensity:.30,roughness:.38,metalness:.28}),
};
const flatRing=geo.ring.clone().rotateX(-Math.PI/2);
const factionColor=tank=>tank.id===0?0xffd88c:tank.team===0?0x7bedff:0xff966b;
const newObject=new T.Object3D();
const TAU=Math.PI*2;

function weatherTile(){
  const size=128,rgba=new Uint8Array(size*size*4);
  function noise(u,v,frequency,seed){
    const x=u*frequency,y=v*frequency,i=Math.floor(x),j=Math.floor(y);
    const hash=(a,b)=>{
      const h=Math.imul(a%frequency+seed,1597334677)^Math.imul(b%frequency+seed,3812015801);
      return (Math.imul(h^h>>>15,2246822519)>>>0)/4294967296;
    };
    const fx=x-i,fy=y-j;
    const sx=fx*fx*(3-2*fx),sy=fy*fy*(3-2*fy);
    return T.MathUtils.lerp(T.MathUtils.lerp(hash(i,j),hash(i+1,j),sx),T.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),sx),sy);
  }
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,p=4*(x+y*size);
    rgba[p]=(noise(u,v,4,17)*.66+noise(u,v,10,47)*.34)*255;
    rgba[p+1]=(noise(u,v,24,29)*.64+noise(u,v,42,71)*.36)*255;
    rgba[p+2]=noise(u,v,83,83)*255;
    rgba[p+3]=255;
  }
  const texture=new T.DataTexture(rgba,size,size,T.RGBAFormat);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.generateMipmaps=true;
  texture.minFilter=T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
const surfaceDetail=weatherTile();
function frondGeometry(){
  const positions=[],curve=f=>Math.sin(f*2.8)*.54-f*f*.38;
  for(let i=0;i<12;i++){
    const a=i/12,b=(i+1)/12;
    const rib=.036*(1-a)+.004;
    positions.push(a,curve(a),-rib,b,curve(b),-rib,b,curve(b),rib,a,curve(a),-rib,b,curve(b),rib,a,curve(a),rib);
    if(i===0)continue;
    const w=Math.sin(a*Math.PI)**.77*.31;
    const tip=Math.min(1,b+.081);
    for(const side of [-1,1]){
      positions.push(a,curve(a),0,b,curve(b),0,tip,curve(tip)-w*.58,side*w);
      positions.push(a,curve(a),0,tip,curve(tip)-w*.58,side*w,a+.057,curve(a+.057)-w*.32,side*w*.47);
    }
  }
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  result.computeVertexNormals();
  return result;
}
const frond=frondGeometry();
shared.leaf.side=shared.leafLit.side=T.DoubleSide;

function duneGrass(){
  const positions=[],colors=[];
  const root=new T.Color(0x766e48),tip=new T.Color(0xbac172),tone=new T.Color();
  for(let i=0;i<11;i++){
    const a=i*2.39996,dx=Math.cos(a),dz=Math.sin(a);
    const extent=.34+Math.sin(i*1.92)**2*.55,height=.37+Math.cos(i*2.37)**2*.52;
    const width=.042+Math.sin(i*3.47)**2*.048;
    const vertices=[
      [-dz*width,.02,dx*width,0],[dz*width,.02,-dx*width,0],
      [dx*extent*.49+dz*width*.7,height*.66,dz*extent*.49-dx*width*.7,.58],
      [dx*extent*.49-dz*width*.7,height*.66,dz*extent*.49+dx*width*.7,.58],
      [dx*extent,height,dz*extent,1],
    ];
    for(const index of [0,1,2,0,2,3,3,2,4]){
      const [x,y,z,mix]=vertices[index];
      positions.push(x,y,z);
      tone.copy(root).lerp(tip,mix*.86).multiplyScalar(.77+Math.sin(i*1.71)**2*.4);
      colors.push(tone.r,tone.g,tone.b);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  return geometry;
}
const grassGeometry=duneGrass();

class Batches {
  constructor(){this.groups=new Map();}
  place(geometry,material,x,y,z,sx,sy,sz,yaw=0,roll=0,pitch=0){
    const key=geometry.id+'/'+material.id;
    if(!this.groups.has(key))this.groups.set(key,{geometry,material,matrices:[]});
    newObject.position.set(x,y,z);newObject.scale.set(sx,sy,sz);newObject.rotation.set(pitch,yaw,roll);
    newObject.updateMatrix();this.groups.get(key).matrices.push(newObject.matrix.clone());
  }
  finish(parent){
    for(const {geometry,material,matrices} of this.groups.values()) {
      const mesh=new T.InstancedMesh(geometry,material,matrices.length);
      matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
      mesh.receiveShadow=true;mesh.castShadow=geometry!==geo.block;mesh.computeBoundingSphere();parent.add(mesh);
    }
  }
  combine(parent){
    const batches=new Map();
    for(const {geometry,material,matrices} of this.groups.values()){
      if(!batches.has(material))batches.set(material,[]);
      const layer=batches.get(material);
      const template=geometry.index?geometry.toNonIndexed():geometry;
      for(const matrix of matrices)layer.push(template.clone().applyMatrix4(matrix));
      if(template!==geometry)template.dispose();
    }
    for(const [material,parts] of batches){
      const mesh=new T.Mesh(mergeGeometries(parts),material);
      parts.forEach(part=>part.dispose());
      mesh.castShadow=mesh.receiveShadow=true;
      parent.add(mesh);
    }
  }
}

function coastOffset(angle,art){
  const phase=art*1.23;
  return 2.35+Math.sin(angle*3+phase)*1.1+Math.cos(angle*5-phase)*.65;
}

function shoreGeometry(geometry,art){
  const positions=geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),r=Math.hypot(x,z);
    if(r<.01)continue;
    const scale=1+coastOffset(Math.atan2(z,x),art)/r;
    positions.setX(i,x*scale);
    positions.setZ(i,z*scale);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function shoreTerraces(radius,art,palette){
  const positions=[],colors=[],indices=[],segments=144;
  const layers=[
    [-.09,-.018,palette.sand],[.4,-.31,palette.sand],[1.1,-.55,palette.earth],
    [2.05,-.81,palette.sand],[2.52,-1.24,palette.earth],
    [3.7,-1.66,palette.sand],[4.12,-2.1,palette.earth],[5.45,-2.65,palette.earth],
  ];
  for(let row=0;row<layers.length;row++){
    const [offset,height,hex]=layers[row];
    const color=new T.Color(hex);
    for(let i=0;i<=segments;i++){
      const angle=i/segments*TAU,wave=Math.sin(angle*11+art*.73),ledge=Math.sin(angle*19-row*.39);
      const signature=coastOffset(angle,art);
      const irregularity=Math.abs(offset)*(.13*wave+.08*ledge);
      const edge=radius+signature+offset+irregularity;
      const y=height+Math.min(.105,Math.abs(height)*.068)*(wave+ledge*.65);
      positions.push(Math.cos(angle)*edge,y,Math.sin(angle)*edge);
      const variation=.94+wave*.079+ledge*.03;
      colors.push(color.r*variation,color.g*variation,color.b*variation);
      if(row===layers.length-1||i===segments)continue;
      const a=row*(segments+1)+i,b=a+1,c=a+segments+1;
      indices.push(a,b,c,b,c+1,c);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);geometry.computeVertexNormals();
  return geometry;
}

function surface(palette,radius,art) {
  const material=standard(palette.sand,.95,.03);
  material.onBeforeCompile=shader=>{
    shader.uniforms.surfaceRadius={value:radius};
    shader.uniforms.roadTint={value:new T.Color(palette.route)};
    shader.uniforms.artStyle={value:art};
    shader.uniforms.surfaceDetail={value:surfaceDetail};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 landPos;');
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlandPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 landPos;
uniform float surfaceRadius;
uniform vec3 roadTint;
uniform float artStyle;
uniform sampler2D surfaceDetail;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec2 p=landPos.xz;
float d=length(p);
vec3 basin=texture2D(surfaceDetail,p*.014+vec2(.31,.07)).rgb;
vec3 sediment=texture2D(surfaceDetail,vec2(p.x+p.y*.18,p.y-p.x*.16)*.044).rgb;
float n=basin.r*.51+sediment.g*.32+sediment.b*.17;
float axis=abs(p.x*.75+p.y*.6+sin(p.y*.09)*2.);
float routeWidth=3.;
float aux=abs(p.x*.25-p.y+11.);
float markings=0.;
if(artStyle==1.){
  vec2 grid=abs(mod(p+vec2(10.,4.),29.)-14.5);
  axis=min(grid.x,grid.y);
  aux=42.;
  routeWidth=4.75;
  float apron=1.-smoothstep(9.5,11.,max(grid.x,grid.y));
  diffuseColor.rgb=mix(diffuseColor.rgb,roadTint*.78,apron*.26);
  markings=(1.-smoothstep(.09,.23,abs(axis-3.11)))*step(.28,fract((p.x+p.y)*.32));
}else if(artStyle==2.){
  float bearing=d>.001?atan(p.y,p.x):0.;
  axis=min(abs(d-21.),abs(d-42.));
  aux=abs(sin(bearing*3.))*d*.49;
  routeWidth=2.25;
  markings=(1.-smoothstep(.10,.18,abs(d-11.5)))*step(.25,fract(bearing*8.));
  float alloy=1.-smoothstep(.055,.14,min(abs(fract(p.x*.18)-.5),abs(fract(p.y*.18)-.5)));
  diffuseColor.rgb*=1.-alloy*.11;
}else if(artStyle==3.){
  vec2 rotated=mat2(.83,.55,-.55,.83)*p;
  axis=abs(abs(rotated.x)+abs(rotated.y)*.85-35.);
  aux=abs(rotated.x+rotated.y*.24);
  routeWidth=2.15;
  markings=(1.-smoothstep(.08,.2,abs(axis-2.15)))*step(.51,fract(d*.35));
}else if(artStyle==4.){
  axis=abs(p.x*.61+p.y*.7+sin(p.y*.052)*11.);
  aux=abs(p.y-17.-sin(p.x*.044)*17.);
  routeWidth=2.65;
}
float lane=1.-smoothstep(routeWidth*.74,routeWidth*1.47,axis);
float lane2=1.-smoothstep(1.5,3.8,aux);
float road=max(lane,lane2)*(1.-smoothstep(surfaceRadius-19.,surfaceRadius-6.,d));
diffuseColor.rgb=mix(diffuseColor.rgb,roadTint,road*.8)*(0.79+n*.44);
float angle=atan(p.y,p.x);
float coastR=d-surfaceRadius-2.35-sin(angle*3.+artStyle*1.23)*1.1-cos(angle*5.-artStyle*1.23)*.65;
float shore=smoothstep(-12.,-1.9,coastR+(basin.r-.48)*4.1);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.19,1.14,1.05),shore*.67);
float stripe=(1.-smoothstep(.16,.34,axis))*step(.68,fract(p.y*.16))*step(artStyle,3.)*(1.-shore);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.35,.26),stripe*.32);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.47,.39,.25),markings*.40*(1.-shore));
float twin=abs(axis-routeWidth*1.17);
float tire=(1.-smoothstep(.05,.21,twin))*road;
diffuseColor.rgb*=1.-tire*.29;
float grit=smoothstep(.57,.79,sediment.g)*smoothstep(.34,.62,basin.r);
float brush=smoothstep(.45,.70,basin.r)*(1.-road)*(1.-shore);
vec3 mineral=mix(vec3(.64,.78,.58),vec3(.61,.68,.79),step(1.5,artStyle)*step(artStyle,2.5));
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*mineral,brush*.77);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.38,.48,.51),grit*.45);
float wornEdges=(1.-smoothstep(.07,.2,abs(twin-.51)))*road;
diffuseColor.rgb*=1.+wornEdges*.08;
float wet=smoothstep(-2.35,.1,coastR+(sediment.r-.5)*1.7);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.47,.62,.57),wet*.79);
float landRelief=(basin.g*.045+sediment.g*.038+sediment.b*.017)*(1.-road*.75);
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
roughnessFactor=clamp(roughnessFactor-wet*.42-road*(.08+sediment.r*.11)+grit*.05,.44,1.);
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
vec3 terrainDx=dFdx(-vViewPosition),terrainDy=dFdy(-vViewPosition);
vec3 terrainU=cross(terrainDy,normal),terrainV=cross(normal,terrainDx);
float terrainArea=dot(terrainDx,terrainU);
vec3 terrainSlope=dFdx(landRelief)*terrainU+dFdy(landRelief)*terrainV;
normal=normalize(max(.000001,abs(terrainArea))*normal-sign(terrainArea)*terrainSlope);
`);
  };
  material.customProgramCacheKey=()=>'terrain-art-v3';
  return material;
}

function oceanMaterial(palette,radius,art) {
  return new T.ShaderMaterial({
    uniforms:{clock:{value:0},base:{value:new T.Color(palette.sea)},foam:{value:new T.Color(palette.foam)},mist:{value:new T.Color(palette.mist)},radius:{value:radius},phase:{value:art*1.23},detail:{value:surfaceDetail}},
    vertexShader:`varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:`varying vec3 wp;uniform float clock;uniform vec3 base;uniform vec3 foam;uniform vec3 mist;uniform float radius;uniform float phase;uniform sampler2D detail;
void main(){vec2 p=wp.xz;float r=length(p);float a=sin(p.x*.19+p.y*.27-clock*.42),b=sin(p.x*.56-p.y*.18+clock*.749);
float dist=length(wp-cameraPosition);
float ridge=pow(max(0.,a*.54+b*.46),8.);
float angle=atan(p.y,p.x);
vec3 bed=texture2D(detail,p*.021+vec2(.31,.43)).rgb;
float coastR=r-radius-5.5-sin(angle*3.+phase)*1.1-cos(angle*5.-phase)*.65;
float shore=1.-smoothstep(.2,15.,coastR+(bed.r-.5)*5.1);
float wave=sin(coastR*.98+clock*1.4+a*.74+(bed.g-.5)*1.2);
float surf=pow(max(0.,wave),9.)*shore*smoothstep(.15,.69,bed.r+a*.19);
vec3 col=mix(base*.48,base*1.60,.45+a*.10+b*.07+ridge*.24);
vec3 lagoon=mix(base*2.27,foam,.15+bed.r*.14);
col=mix(col,lagoon,shore*.84);
col*=1.-shore*.18*smoothstep(.54,.81,bed.g+bed.r*.22);
float ripples=max(0.,sin(p.x*2.5+p.y*.56+a*1.2-clock*.71)*b);
float breaker=pow(max(0.,sin(coastR*1.87+clock*2.1+b*.85)),9.)*max(0.,1.-abs(coastR-.6)*.22)*bed.g;
col=mix(col,foam,surf*.65+breaker*.41+pow(ripples,14.)*.073*(1.-smoothstep(130.,320.,dist)));
vec2 toward=normalize(cameraPosition.xz-p+vec2(.00001));
float sunPath=pow(max(0.,dot(toward,normalize(vec2(-40.,-28.)))),15.);
float facets=smoothstep(.38,.98,a*.54+b*.46);
col+=foam*sunPath*facets*(.23+.18*shore)*(1.-smoothstep(105.,310.,dist));
float grazing=1.-clamp(abs(wp.y-cameraPosition.y)/max(.1,dist),0.,1.);
col=mix(col,mist,mix(1.-exp(-dist*dist*.000009),1.,pow(grazing,8.)*.34));
gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
}

function weatheredMaterial(material,masonry){
  material.onBeforeCompile=shader=>{
    shader.uniforms.weatherTile={value:surfaceDetail};
    shader.uniforms.masonry={value:masonry};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 weatherPos;');
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
vec4 weatherWorld=vec4(transformed,1.);
#ifdef USE_INSTANCING
  weatherWorld=instanceMatrix*weatherWorld;
#endif
weatherPos=(modelMatrix*weatherWorld).xyz;
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 weatherPos;
uniform sampler2D weatherTile;
uniform float masonry;
`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec3 p=weatherPos;
vec3 variation=texture2D(weatherTile,vec2(p.x+p.z*.67,p.y+p.z*.45)*.103).rgb;
float chips=smoothstep(.56,.82,variation.g+variation.r*.17);
float moisture=(1.-smoothstep(.0,1.8,p.y+variation.r*.41))*masonry;
float layers=(1.-smoothstep(.08,.22,abs(fract((p.y+variation.r*.15)*1.1)-.5)))*(1.-masonry);
diffuseColor.rgb*=.84+variation.r*.27+variation.b*.075-layers*.13;
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.51,.55,.45),moisture*.34+chips*.19);
`);
  };
  material.customProgramCacheKey=()=>'coastal-wear';
  return material;
}

function softContact(){
  return new T.ShaderMaterial({
    colorWrite:true,transparent:true,depthWrite:false,
    uniforms:{shade:{value:new T.Color(0x1a1818)}},
    vertexShader:`varying vec2 at;
    void main(){
      at=position.xz;
      gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec2 at;uniform vec3 shade;
    void main(){
      float shadow=1.-smoothstep(.19,1.,length(at));
      gl_FragColor=vec4(shade,shadow*.32);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

function supplyPad(){
  const parts=[
    [geo.lowCylinder,0,.09,0,.86,.17,.86,0,0x292e33],
    [geo.lowCylinder,0,.171,0,.81,.055,.81,0,0x916b3c],
    [geo.lowCylinder,0,.205,0,.68,.061,.68,0,0x373e45],
  ];
  for(let i=0;i<3;i++){
    const angle=i*TAU/3;
    parts.push([geo.block,Math.cos(angle)*.59,.224,Math.sin(angle)*.59,.32,.028,.075,-angle,0xc6a16a]);
  }
  const meshes=parts.map(([shape,x,y,z,sx,sy,sz,yaw,hex])=>{
    const geometry=shape.index?shape.toNonIndexed():shape.clone();
    const color=new T.Color(hex);
    const colors=new Float32Array(geometry.attributes.position.count*3);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    return geometry.scale(sx,sy,sz).rotateY(yaw).translate(x,y,z);
  });
  const geometry=mergeGeometries(meshes);
  for(const mesh of meshes)mesh.dispose();
  return geometry;
}

function skyline(palette) {
  return new T.ShaderMaterial({
    uniforms:{horizon:{value:new T.Color(palette.mist)},zenith:{value:new T.Color(palette.zenith)}},
    depthWrite:false,side:T.BackSide,
    vertexShader:`varying vec3 dir;void main(){
      dir=position;
      gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);
    }`,
    fragmentShader:`varying vec3 dir;uniform vec3 horizon;uniform vec3 zenith;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 p){
        vec2 i=floor(p),f=smoothstep(0.,1.,fract(p));
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      void main(){
        vec3 ray=normalize(dir);
        float elevation=max(ray.y,0.);
        vec3 col=mix(horizon,zenith,smoothstep(-.055,.52,ray.y));
        vec2 plane=ray.xz*3.4+vec2(ray.y*7.8,-ray.y*4.3);
        float density=noise(plane)*.66+noise(plane*2.1+8.)*.23+noise(plane*4.3-12.)*.11;
        float band=smoothstep(.016,.14,elevation)*(1.-smoothstep(.45,.88,elevation));
        float clouds=smoothstep(.47,.72,density)*band;
        float cloudDepth=smoothstep(.60,.84,density)*band;
        float sunDot=max(0.,dot(ray,normalize(vec3(40.,27.,28.))));
        float glare=pow(sunDot,14.);
        float sunDisc=smoothstep(.9986,.9995,sunDot);
        col=mix(col,horizon*1.65,clouds*.53+glare*.19);
        col=mix(col,horizon*.62,cloudDepth*.27);
        col+=vec3(1.,.74,.48)*(.17*glare+sunDisc*.60);
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

const tankModels=new Map();
const tankCullSphere=new T.Sphere(new T.Vector3(),5.9);
function enemyModel(role, friendly) {
  const key=role+'/'+friendly;
  if(tankModels.has(key)){
    const root=tankModels.get(key).clone(true);
    return {root,body:root.getObjectByName('ai-body'),turret:root.getObjectByName('ai-turret'),barrel:root.getObjectByName('ai-cannon')};
  }
  const root=new T.Group(),body=new T.Group(),turret=new T.Group(),barrel=new T.Group();
  body.name='ai-body';turret.name='ai-turret';barrel.name='ai-cannon';
  root.add(body,turret);turret.position.y=1.81;turret.add(barrel);
  const b=new Batches(),top=new Batches(),tube=new Batches();
  const color=friendly?shared.friendly:[shared.enemy1,shared.enemy2,shared.enemy3][role];
  const glow=friendly?shared.friendly:shared.hostile;
  for(const z of [-1.45,1.45]){
    b.place(geo.box,shared.wheel,0,.57,z,4.91,1.13,1);
    b.place(geo.box,shared.black,0,.045,z,4.49,.14,1.05);
    b.place(geo.box,color,-.13,1.25,z,4.75,.34,1.08);
    b.place(geo.box,shared.primer,-.25,1.12,z*1.37,4.36,.3,.16);
    for(let i=0;i<5;i++){
      const x=-1.78+i*.89,axle=i===0||i===4?.43:.51;
      b.place(geo.cylinder,shared.rim,x,.56,z*1.35,axle,.17,axle,0,0,Math.PI/2);
      b.place(geo.lowCylinder,shared.wheel,x,.56,z*1.42,axle*.68,.095,axle*.68,0,0,Math.PI/2);
      b.place(geo.lowCylinder,shared.steel,x,.56,z*1.47,.15,.12,.15,0,0,Math.PI/2);
    }
    for(let i=0;i<12;i++){
      const x=-2.15+i*.39;
      b.place(geo.block,shared.rim,x,.125,z,.18,.12,1.09);
      b.place(geo.block,shared.rim,x,.985,z,.18,.11,1.08);
    }
    for(const x of [-2.18,2.18]){
      b.place(geo.box,shared.primer,x,1.11,z,.59,.34,1.06,0,x>0?.39:-.39);
      b.place(geo.box,glow,x*1.05,1.46,z,.15,.14,.44);
    }
  }
  b.place(geo.box,shared.black,0,1.14,0,4.91,.94,3.03);
  b.place(geo.box,color,.8,1.59,0,3.15,.52,2.84,0,-.13);
  b.place(geo.box,shared.primer,2.38,1.06,0,.36,.56,2.74,0,.26);
  b.place(geo.box,shared.rim,2.55,.93,0,.23,.28,2.53);
  for(let i=0;i<5;i++)b.place(geo.block,shared.primer,-1.41-i*.16,1.58,0,.08,.11,1.49);
  for(const z of [-.94,.94]){
    b.place(geo.box,shared.rim,-2.27,1.3,z,.45,.39,.39);
    b.place(geo.lowCylinder,shared.black,-2.53,1.31,z,.14,.12,.15,0,Math.PI/2);
  }
  top.place(geo.lowCylinder,color,-.44,.22,0,1.35,1.19,1.24,Math.PI/9);
  top.place(geo.lowCylinder,shared.primer,-.61,.83,0,.79,.18,.79);
  top.place(geo.lowCylinder,shared.rim,-.61,.94,0,.64,.11,.64);
  top.place(geo.box,shared.black,.6,.2,0,1.43,.74,.98);
  for(const z of [-.93,.93]){
    top.place(geo.box,shared.primer,.25,.42,z,1.68,.49,.29,z>0?.22:-.22);
    top.place(geo.box,glow,.45,.49,z*1.19,.49,.12,.14,z>0?.22:-.22);
  }
  if(role===0){
    for(const z of [-.92,.92])top.place(geo.box,shared.brass,-.35,.72,z,1.7,.36,.23);
    top.place(geo.box,shared.rim,-1.16,.61,0,.42,.37,1.81);
  }else if(role===1){
    top.place(geo.box,shared.rim,-1.14,.64,0,1.04,.38,1.83);
    top.place(geo.lowCylinder,shared.black,-1.32,1.33,.59,.085,1.24,.085,0,-.22);
    top.place(geo.box,shared.steel,-.96,1.14,-.57,.64,.43,.68,0,-.13);
    top.place(geo.box,glow,-.57,1.14,-.57,.16,.15,.44);
  }else{
    for(const z of [-.86,.86]){
      top.place(geo.box,shared.black,-.52,.84,z,1.93,.77,.63,0,.12);
      top.place(geo.box,shared.brass,-.52,1.21,z,1.69,.16,.44,0,.12);
      for(let i=0;i<3;i++)top.place(geo.block,shared.steel,-.98+i*.4,1.35,z,.19,.15,.43);
    }
  }
  const tip=[3.09,3.42,3.02][role],width=[.32,.24,.42][role];
  tube.place(geo.cylinder,shared.rim,1.82,.2,0,width*.67,tip-1.02,width*.67,0,Math.PI/2);
  tube.place(geo.cylinder,shared.primer,1.05,.2,0,width*1.14,.57,width*1.14,0,Math.PI/2);
  tube.place(geo.cylinder,color,tip-.14,.2,0,width,.62,width,0,Math.PI/2);
  tube.place(geo.cylinder,shared.black,tip+.18,.2,0,width*.66,.045,width*.66,0,Math.PI/2);
  b.combine(body);top.combine(turret);tube.combine(barrel);
  tankModels.set(key,root);
  return enemyModel(role,friendly);
}

export class CombatView {
  constructor(host) {
    this.renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
    this.renderer.outputColorSpace=T.SRGBColorSpace;
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=1.04;
    this.renderer.shadowMap.enabled=true;
    this.renderer.shadowMap.type=T.PCFSoftShadowMap;
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(42,1,.15,720);
    this.center=new T.Vector3();
    this.target=new T.Vector3();
    this.ray=new T.Raycaster();
    this.groundPlane=new T.Plane(new T.Vector3(0,1,0),0);
    this.cursor=new T.Vector2();
    this.focus=new T.Vector3();
    this.temp=new T.Vector3();
    this.healthMarker=new T.Object3D();
    this.healthColor=new T.Color();
    this.enemyFrustum=new T.Frustum();
    this.enemyClip=new T.Matrix4();
    this.shadowTransform=new T.Matrix4().makeScale(3.7,1,2.8);
    this.pickupBaseTransform=new T.Matrix4();
    this.camInitialized=false;
    this.cameraMode='overhead';
    this.cameraPitch=.11;
    this.map=null;
    this.tanks=[];
    this.pickupMap=new Map();
    this.pickupPool=new Map();
    this.mode='menu';
    this.time=0;
    this.shake=0;
    this.blast=new T.PointLight(0xffb268,0,15,2);
    this.blast.layers.set(2);
    this.blastStrength=0;
    this.scene.add(this.blast);
    this.mobile=false;
    this.renderScale=1;
    this.frameWindow=0;
    this.frameWindowTime=0;
    this.fastWindows=0;
    const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(this.renderer);
    this.env=pmrem.fromScene(room,.04);
    room.dispose();pmrem.dispose();this.scene.environment=this.env.texture;this.scene.environmentIntensity=.72;
    this.hemi=new T.HemisphereLight(0xf6f0da,0x647380,2.1);this.scene.add(this.hemi);
    this.sun=new T.DirectionalLight(0xffe2aa,3.25);
    this.sun.position.set(40,82,28);this.sun.castShadow=true;
    Object.assign(this.sun.shadow.camera,{left:-77,right:77,top:70,bottom:-70,near:2,far:200});
    this.sun.shadow.bias=-.0004;this.sun.shadow.normalBias=.12;
    this.sun.shadow.autoUpdate=false;
    this.nextShadow=0;
    this.sun.shadow.mapSize.set(1024,1024);this.scene.add(this.sun);
    const rim=new T.DirectionalLight(0x92d6ef,.95);rim.position.set(-28,22,-50);this.scene.add(rim);
    this.canvas=this.renderer.domElement;this.canvas.setAttribute('aria-label','3D 坦克戰場');
    host.append(this.canvas);
    this.resize();
    new ResizeObserver(()=>this.resize()).observe(host);
  }
  resize() {
    const w=this.canvas.parentElement.clientWidth,h=this.canvas.parentElement.clientHeight;
    if(!w||!h)return;
    this.mobile=w<760||h<520;
    if(this.mobile)this.camera.layers.disable(2);
    else this.camera.layers.enable(2);
    this.nativePixelRatio=Math.min(devicePixelRatio,this.mobile?1.15:1.55);
    this.renderer.setPixelRatio(this.nativePixelRatio*this.renderScale);
    this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
  }
  updateRenderScale(dt){
    if(dt<=0)return;
    this.frameWindow++;
    this.frameWindowTime+=dt;
    if(this.frameWindow<54)return;
    const average=this.frameWindowTime/this.frameWindow;
    this.frameWindow=this.frameWindowTime=0;
    if(average>.0195){
      this.fastWindows=0;
      this.setRenderScale(Math.max(.84,this.renderScale-.08));
    }else if(average<.0175){
      if(++this.fastWindows<2)return;
      this.fastWindows=0;
      this.setRenderScale(Math.min(1,this.renderScale+.08));
    }else this.fastWindows=0;
  }
  setRenderScale(scale){
    if(Math.abs(scale-this.renderScale)<.001)return;
    this.renderScale=scale;
    this.renderer.setPixelRatio(this.nativePixelRatio*scale);
  }
  setArena(id,tanks,mode='play') {
    if(this.map) {
      this.scene.remove(this.map);
      this.map.traverse(object=>{if(object.isInstancedMesh)object.dispose();});
      for(const item of this.map.userData.disposables)item.dispose();
    }
    this.map=new T.Group();this.map.userData.disposables=[];
    this.pickupMap.clear();this.pickupPool.clear();this.scene.add(this.map);
    this.mode=mode;this.camInitialized=false;
    this.frameWindow=this.frameWindowTime=this.fastWindows=0;
    this.setRenderScale(1);
    this.blastStrength=this.blast.intensity=0;
    const spec=ARENAS[id]??ARENAS.custom,palette=PALETTE[id]??PALETTE.custom,r=(LEVELS[id]??LEVELS.custom).size;
    const art=MAP_ART[id]??MAP_ART.custom;
    const palms=PALM_GROVES[id]??PALM_GROVES.custom;
    const lighting=MAP_LIGHTS[art];
    this.scene.background=new T.Color(palette.mist);this.scene.fog=new T.FogExp2(palette.mist,lighting.fog);
    const skyGeometry=new T.SphereGeometry(620,32,20),skyMaterial=skyline(palette);
    this.sky=new T.Mesh(skyGeometry,skyMaterial);
    this.sky.renderOrder=-20;this.sky.frustumCulled=false;
    this.map.add(this.sky);
    this.map.userData.disposables.push(skyGeometry,skyMaterial);
    const shadowExtent=Math.max(66,r+9);
    Object.assign(this.sun.shadow.camera,{left:-shadowExtent,right:shadowExtent,top:shadowExtent,bottom:-shadowExtent,far:250});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.needsUpdate=true;
    this.hemi.color.setHex(lighting.fill);
    this.hemi.groundColor.setHex(lighting.bounce);
    this.hemi.intensity=lighting.ambient;
    this.sun.color.setHex(lighting.key);
    this.sun.intensity=lighting.sun;
    this.sun.position.set(49,lighting.keyHeight,37);
    const terrainM=surface(palette,r,art),oceanM=oceanMaterial(palette,r,art);
    const g=shoreGeometry(new T.CircleGeometry(r,144).rotateX(-Math.PI/2),art);
    const terrain=new T.Mesh(g,terrainM);terrain.receiveShadow=true;this.map.add(terrain);
    const cliffG=shoreTerraces(r,art,palette);
    const cliffM=weatheredMaterial(new T.MeshStandardMaterial({vertexColors:true,roughness:.86,metalness:.01}),0);
    const cliff=new T.Mesh(cliffG,cliffM);cliff.receiveShadow=true;this.map.add(cliff);
    const waterG=new T.PlaneGeometry(1800,1800),water=new T.Mesh(waterG,oceanM);
    water.rotation.x=-Math.PI/2;water.position.y=-2.35;this.map.add(water);this.ocean=oceanM;
    this.map.userData.disposables.push(g,cliffG,waterG,terrainM,oceanM,cliffM);
    this.populate(spec,r,palette,art,palms);
    const markerGeometry=new T.PlaneGeometry(1,1);
    const markerBg=new T.MeshBasicMaterial({color:0x171a22,transparent:true,opacity:.94});
    const markerFg=new T.MeshBasicMaterial({color:0xffffff});
    this.enemyHealth=[markerBg,markerFg].map(material=>{
      const mesh=new T.InstancedMesh(markerGeometry,material,tanks.length);
      mesh.frustumCulled=false;mesh.renderOrder=4;this.map.add(mesh);return mesh;
    });
    this.map.userData.disposables.push(markerGeometry,markerBg,markerFg);
    const shadowGeometry=new T.CircleGeometry(1,22).rotateX(-Math.PI/2);
    const shadowMaterial=softContact();
    this.groundShadows=new T.InstancedMesh(shadowGeometry,shadowMaterial,tanks.length);
    this.groundShadows.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.groundShadows.frustumCulled=false;
    this.map.add(this.groundShadows);
    const coverContacts=new T.InstancedMesh(shadowGeometry,shadowMaterial,spec.cover.length+palms.length);
    spec.cover.forEach(([x,z,d],i)=>{
      newObject.position.set(x,.019,z);newObject.scale.set(d*1.12,1,d*.98);newObject.rotation.set(0,0,0);newObject.updateMatrix();
      coverContacts.setMatrixAt(i,newObject.matrix);
    });
    palms.forEach(([x,z],i)=>{
      newObject.position.set(x,.019,z);newObject.scale.set(1.85,1,1.55);newObject.updateMatrix();
      coverContacts.setMatrixAt(spec.cover.length+i,newObject.matrix);
    });
    this.map.add(coverContacts);
    this.map.userData.disposables.push(shadowGeometry,shadowMaterial);
    const padGeometry=supplyPad();
    const padMaterial=new T.MeshStandardMaterial({vertexColors:true,roughness:.57,metalness:.52});
    this.pickupBases=new T.InstancedMesh(padGeometry,padMaterial,24);
    this.pickupBases.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.pickupBases.count=0;
    this.pickupBases.frustumCulled=false;
    this.map.add(this.pickupBases);
    this.map.userData.disposables.push(padGeometry,padMaterial);
    this.tanks=[];
    this.enemyParts=new Map();
    for(const t of tanks){
      const model=t.id?enemyModel(t.role??t.id%3,t.team===0):createBlackRedTank();
      if(!t.id) {
        model.root.scale.setScalar(.52);
        model.body.position.y=1.68;model.turret.position.y=4.04;
        this.firstPersonTube=model.barrel.clone(true);
        this.firstPersonTube.scale.set(.50,.40,.44);
        this.firstPersonTube.visible=false;
        this.map.add(this.firstPersonTube);
      }
      const holder=new T.Group();holder.add(model.root);
      const instanceParts=t.id?this.registerEnemyParts(model):null;
      const wearM=standard(0x667482,.48,.62);
      const shield=new T.Mesh(geo.sphere,new T.MeshBasicMaterial({color:0x63d8fa,transparent:true,opacity:.19,depthWrite:false,wireframe:true}));
      shield.scale.set(4,2.55,3.8);shield.position.y=1.2;holder.add(shield);
      const armor=[];
      if(!t.id)for(const z of [-3.94,3.94]){
        const panel=new T.Mesh(geo.box,wearM);panel.scale.set(4.6,.69,.24);panel.position.set(0,1.17,z);model.body.add(panel);armor.push(panel);
      }
      const boost=new T.Mesh(geo.box,new T.MeshStandardMaterial({color:0x77d6cd,emissive:0x35b59f,emissiveIntensity:.8}));
      boost.position.set(-4.45,.02,0);boost.scale.set(.72,.76,2.25);model.body.add(boost);
      const charge=new T.Mesh(geo.cylinder,new T.MeshStandardMaterial({color:0xfa8b55,emissive:0xd94b2e,emissiveIntensity:.73}));
      charge.position.set(1.9,.04,0);charge.rotation.z=Math.PI/2;charge.scale.set(.72,.16,.72);model.barrel.add(charge);
      const marker=new T.Mesh(flatRing,new T.MeshBasicMaterial({color:factionColor(t),transparent:true,opacity:t.id?.7:.91,depthWrite:false}));
      marker.scale.setScalar(t.id?2.8:3.35);marker.position.y=.055;holder.add(marker);
      this.map.userData.disposables.push(wearM,shield.material,marker.material,boost.material,charge.material);
      this.map.add(holder);
      this.tanks[t.id]={...model,holder,shield,armor,boost,charge,marker,instanceParts,flash:0};
    }
    for(const [key,part] of this.enemyParts){
      if(part.capacity===1){
        part.section.add(part.source);
        this.enemyParts.delete(key);
        continue;
      }
      const mesh=part.mesh=new T.InstancedMesh(part.geometry,part.material,part.capacity);
      part.section=part.source=null;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.count=0;
      mesh.frustumCulled=false;
      mesh.castShadow=mesh.receiveShadow=true;
      this.map.add(mesh);
    }
  }
  registerEnemyParts(model){
    const result=[];
    for(const section of [model.body,model.turret,model.barrel]){
      for(const mesh of [...section.children]){
        if(!mesh.isMesh)continue;
        const key=mesh.geometry.id;
        let part=this.enemyParts.get(key);
        if(!part){
          part={geometry:mesh.geometry,material:mesh.material,capacity:0,section,source:mesh};
          this.enemyParts.set(key,part);
        }
        part.capacity++;
        result.push({part,section});
        mesh.removeFromParent();
      }
    }
    return result;
  }
  updateTankInstances(world){
    for(const {mesh} of this.enemyParts.values())mesh.count=0;
    const shadows=this.groundShadows;
    shadows.count=0;
    this.enemyClip.multiplyMatrices(this.camera.projectionMatrix,this.camera.matrixWorldInverse);
    this.enemyFrustum.setFromProjectionMatrix(this.enemyClip);
    for(const tank of world.tanks){
      if(!tank.alive)continue;
      tankCullSphere.center.set(tank.x,1.8,tank.z);
      if(!this.enemyFrustum.intersectsSphere(tankCullSphere))continue;
      const model=this.tanks[tank.id];
      if(model.holder.visible){
        this.shadowTransform.setPosition(tank.x,.024,tank.z);
        shadows.setMatrixAt(shadows.count++,this.shadowTransform);
      }
      if(!tank.id)continue;
      model.holder.updateMatrixWorld(true);
      for(const {part,section} of model.instanceParts){
        const mesh=part.mesh;
        if(!mesh)continue;
        mesh.setMatrixAt(mesh.count++,section.matrixWorld);
      }
    }
    if(shadows.count)shadows.instanceMatrix.needsUpdate=true;
    for(const {mesh} of this.enemyParts.values())if(mesh.count)mesh.instanceMatrix.needsUpdate=true;
  }
  populate(spec,r,palette,art,palms) {
    const b=new Batches(),wall=weatheredMaterial(standard(palette.roof,.55,.28),1),light=new T.MeshStandardMaterial({color:palette.signal,emissive:palette.signal,emissiveIntensity:.58});
    const cliff=weatheredMaterial(standard(palette.earth),0),sand=weatheredMaterial(standard(palette.sand),0),weather=standard(0x525f54),glass=standard(0x314451,.2,.65);
    this.map.userData.disposables.push(wall,light,cliff,sand,weather,glass);
    let rng=3492+r*21;const random=()=>((rng=Math.imul(rng,1664525)+1013904223|0)>>>0)/4294967296;
    for(let i=0;i<130;i++){
      const a=random()*Math.PI*2,d=r+coastOffset(a,art)+random()*3.9;
      b.place(geo.stone,i%3?cliff:sand,Math.cos(a)*d,-1.65,Math.sin(a)*d,1+random()*3,1+random()*1.15,1+random()*2,a,.3);
      if(i%4===0)b.place(geo.stone,weather,Math.cos(a)*d,-.73,Math.sin(a)*d,1.7,.33,2.4,a,.18);
    }
    for(let i=0;i<15;i++){
      const a=i*.45,d=105+random()*145,x=Math.cos(a)*d,z=Math.sin(a)*d,m=6+random()*15;
      b.place(geo.stone,cliff,x,-3,z,m,2.7+random()*5,m*.66,a);
      b.place(geo.stone,sand,x+m*.14,-.2,z,m*.78,2.75,m*.57,-a);
      if(i%3===0){
        b.place(geo.stone,weather,x+m*.4,1.35,z,m*.46,2.1,m*.43,a);
        b.place(geo.stone,cliff,x-m*.38,.52,z-m*.3,m*.66,4.4,m*.38,-a);
      }
    }
    spec.cover.forEach(([x,z,d],i)=>{
      // Painted approach border matches the shape and size of the collision zone.
      for(let j=0;j<12;j++){
        const a=j*Math.PI/6;
        b.place(geo.block,shared.line,x+Math.cos(a)*d,.034,z+Math.sin(a)*d,1.57,.049,.16,-a+Math.PI/2);
      }
      if(spec.theme==='coral'&&i%2===0){
        b.place(geo.box,shared.concrete,x,.3,z,d*1.45,.6,d*1.33,0);
        b.place(geo.box,wall,x,2.01,z,d*1.27,3.65,d*1.17);
        b.place(geo.box,shared.black,x,3.91,z,d*1.36,.29,d*1.25);
        b.place(geo.box,shared.hatch,x,1.4,z+d*.6,d*.61,2.52,.25);
        for(let j=-2;j<=2;j++){
          b.place(geo.block,shared.rim,x+j*d*.105,1.4,z+d*.637,.12,2.45,.1);
          b.place(geo.block,shared.brass,x+j*d*.25,3.95,z-d*.48,.16,.16,d*.22);
        }
        b.place(geo.box,light,x,2.96,z+d*.62,1.1,.13,.14);
        for(const sign of [-1,1]){
          b.place(geo.box,shared.black,x+sign*d*.48,2.43,z+d*.6,d*.23,.82,.27);
          b.place(geo.box,glass,x+sign*d*.48,2.43,z+d*.63,d*.18,.63,.32);
        }
        b.place(geo.box,shared.rim,x,3.42,z+d*.63,d*.72,.17,.34);
        b.place(geo.box,shared.black,x,4.28,z-d*.24,1.27,.67,1.13);
        b.place(geo.lowCylinder,shared.rim,x,4.9,z-d*.24,.09,1.35,.09);
        if(i===0){
          for(const sign of [-1,1])b.place(geo.block,shared.rim,x+sign*d*.41,5.12,z, .24,2.25,.24);
          b.place(geo.box,shared.black,x,6.27,z,d*.92,.51,1.14);
          for(let s=-1;s<=1;s++)b.place(geo.box,light,x+s*1.16,6.21,z+.59,.67,.21,.08);
          b.place(geo.box,wall,x,6.58,z,d*1.02,.12,1.41,0,.05);
        }
      } else if (spec.theme==='refinery') {
        b.place(geo.cylinder,shared.concrete,x,.21,z,d*.88,.42,d*.88);
        b.place(geo.cylinder,wall,x,2.22,z,d*.73,4,d*.73);
        for(const y of [.52,1.35,3.75,4.4])b.place(geo.cylinder,shared.black,x,y,z,d*.76,.2,d*.76);
        b.place(geo.cylinder,shared.rim,x,4.39,z,d*.58,.19,d*.58);
        b.place(geo.cylinder,shared.rim,x+d*.22,4.75,z,.46,.54,.46);
        b.place(geo.box,light,x,2.34,z+d*.74,d*.45,.16,.3);
        for(let j=0;j<5;j++)b.place(geo.block,shared.brass,x+d*.55+j*.1,.62+j*.67,z+d*.58,1.2,.12,.14);
        for(const s of [1,-1]){
          b.place(geo.cylinder,shared.rim,x+d*.55+s*.47,1.98,z+d*.62,.077,3.38,.077,0,-.14);
          b.place(geo.cylinder,shared.rim,x+s*d*.51,2.61,z-d*.56,.23,3.2,.23);
        }
        b.place(geo.box,shared.black,x-d*.42,4.69,z-d*.2,1.68,.37,.83);
        b.place(geo.cylinder,shared.brass,x-d*.45,5.15,z-d*.19,.23,.73,.23);
        if(i===0||i===5){
          const tx=x-d*.34,tz=z-d*.28,height=i===0?12.8:9.7;
          b.place(geo.cylinder,shared.rim,tx,height*.52,tz,.73,height,.73);
          for(const y of [5.4,7.4,height-.29])b.place(geo.cylinder,shared.black,tx,y,tz,1.02,.28,1.02);
          b.place(geo.cylinder,wall,tx,height-.68,tz,.79,1.12,.79);
          b.place(geo.cylinder,shared.black,tx,height+.06,tz,.9,.33,.9);
          b.place(geo.box,shared.rim,x,5.85,z-d*.27,d*.99,.24,.85);
          b.place(geo.block,shared.brass,x,6.34,z-d*.25,d*.98,.09,.11);
          for(let j=-2;j<=2;j++)b.place(geo.block,shared.brass,x+j*d*.2,6.09,z-d*.25,.09,.57,.09);
        }
      } else if(spec.theme==='storm'){
        b.place(geo.cylinder,shared.concrete,x,.46,z,d*.79,.92,d*.79);
        b.place(geo.lowCylinder,wall,x,2.8,z,d*.47,4.2,d*.47);
        b.place(geo.cylinder,shared.black,x,4.5,z,d*.5,.41,d*.5);
        b.place(geo.diamond,light,x,5.1,z,d*.23,2.35,d*.23);
        for(let j=0;j<4;j++){
          const a=j*Math.PI/2;
          b.place(geo.box,shared.rim,x+Math.cos(a)*d*.43,3.1,z+Math.sin(a)*d*.43,.46,3.75,.47,-a,.23);
          b.place(geo.box,light,x+Math.cos(a)*d*.45,1.16,z+Math.sin(a)*d*.45,.43,.2,.43);
          for(const y of [2.08,2.43,2.78]){
            b.place(geo.block,light,x+Math.cos(a)*d*.475,y,z+Math.sin(a)*d*.475,.1,.12,.65,-a);
          }
        }
        if(d>=8){
          for(let j=0;j<4;j++){
            const a=j*Math.PI*.5+Math.PI*.25;
            const px=x+Math.cos(a)*d*.34,pz=z+Math.sin(a)*d*.34;
            b.place(geo.box,shared.rim,px,6.5,pz,.41,7.65,.41,-a,.1);
            b.place(geo.box,light,px,9.45,pz,.18,1.25,.18);
          }
          b.place(geo.lowCylinder,shared.black,x,10.28,z,d*.35,.45,d*.35);
          b.place(geo.cylinder,light,x,10.25,z,.19,1.35,.19);
          b.place(geo.diamond,light,x,11.82,z,1.03,2.01,1.03);
        }
      } else {
        b.place(geo.stone,cliff,x,1.65,z,d*.83,2.55,d*.8,i,.17);
        b.place(geo.stone,sand,x-d*.49,.9,z+d*.28,d*.43,1.52,d*.47,-i);
        b.place(geo.stone,sand,x+d*.35,2.05,z-d*.22,d*.43,1.43,d*.48,i*.3);
        if(art===3&&i===3){
          b.place(geo.box,shared.rim,x,5.12,z,.33,8.29,.33,0,.11);
          b.place(geo.box,shared.rim,x,8.15,z,4.7,.19,.31,0,.12);
          b.place(geo.box,wall,x-1.2,7.93,z,1.84,.98,.31,0,.12);
          b.place(geo.box,light,x-1.2,7.97,z+.17,1.61,.14,.09,0,.12);
        }
        if(art===4&&i===6){
          for(const side of [-1,1]){
            b.place(geo.box,shared.trunk,x+side*1.51,4.88,z,.33,4.9,.35,0,side*.06);
            b.place(geo.box,shared.black,x+side*1.51,7.48,z,.6,.22,.63);
          }
          b.place(geo.box,shared.trunk,x,6.09,z,3.47,.26,.23);
          b.place(geo.box,wall,x,7.55,z,3.7,1.04,.53);
          b.place(geo.box,light,x,7.53,z+.31,2.74,.17,.11);
        }
      }
      if(art===0&&i===4){
        const at=z-d*.43;
        for(const side of [-1,1]){
          b.place(geo.block,shared.rim,x+side*1.56,4.58,at,.20,2.72,.24);
          b.place(geo.block,shared.brass,x+side*1.56,5.38,at,.25,.44,.27);
        }
        b.place(geo.box,shared.black,x,5.87,at,3.64,.22,.61);
        b.place(geo.box,wall,x,6.30,at,3.03,.69,.26);
        for(let cell=-2;cell<=2;cell++)b.place(geo.block,light,x+cell*.50,6.30,at+.15,.26,.20,.06);
      }
      if(art===1&&i===6){
        const left=x-d*.55,back=z-d*.45;
        b.place(geo.box,shared.black,left,3.27,back,1.1,6.15,1.11);
        for(const height of [1.3,2.4,3.5,4.6,5.7])b.place(geo.block,shared.brass,left,height,back+.57,.93,.16,.10);
        b.place(geo.box,wall,left+1.2,6.36,back,3.47,.31,.60,0,.07);
        b.place(geo.block,shared.rim,left+1.82,5.63,back,.13,1.52,.14);
        b.place(geo.box,shared.steel,left+1.82,4.87,back,.36,.37,.23);
      }
      if(art===2&&i===3){
        for(const side of [-1,1]){
          const px=x+side*d*.52;
          b.place(geo.box,shared.black,px,2.41,z+.48,.43,4.77,.61,0,side*.12);
          b.place(geo.box,light,px,3.3,z+.83,.19,2.33,.15,0,side*.12);
        }
        b.place(geo.box,shared.rim,x,4.89,z+.5,d*1.1,.29,.67);
        b.place(geo.box,light,x,4.83,z+.88,d*.78,.11,.16);
      }
      if((art===3&&i===4)||(art===4&&i===7)){
        const ridge=art===4?1.15:1;
        for(const side of [-1,1]){
          b.place(geo.stone,cliff,x+side*d*.51,3.1*ridge,z,1.3,3.2*ridge,1.41,side*.52,side*.14);
          b.place(geo.stone,weather,x+side*d*.57,4.87*ridge,z+.16,1,.46,1.25,side*.64);
        }
        b.place(geo.stone,sand,x,5.76*ridge,z,d*.61,1.20*ridge,1.52,-.14,.09);
        if(art===4)for(let i=0;i<7;i++)b.place(frond,i%2?shared.leaf:shared.leafLit,x,6.67*ridge,z,1.98,1.2,.82,i*Math.PI/3.5);
      }
      for(let j=0;j<9;j++){
        const a=j*2.41,range=d*(.68+random()*.29);
        b.place(geo.stone,cliff,x+Math.cos(a)*range,.21,z+Math.sin(a)*range,.4+random(),.33+random()*.4,.5,a);
      }
    });
    if(spec.theme==='coral'||spec.theme==='atoll'){
      for(const a of spec.theme==='coral'?[.75,2.58,4.35]:[.61,2.42,4.17,5.41]){
        const x=Math.cos(a)*(r+6),z=Math.sin(a)*(r+6);
        const yacht=(geometry,material,u,y,v,sx,sy,sz)=>b.place(geometry,material,x+u*Math.cos(a)-v*Math.sin(a),y,z+u*Math.sin(a)+v*Math.cos(a),sx,sy,sz,-a);
        yacht(geo.stone,cliff,0,-2,0,8.2,1.25,2.2);
        yacht(geo.box,wall,.15,-.73,0,10.92,.68,2.5);
        yacht(geo.box,shared.black,1.2,-.39,0,7.2,.24,2.66);
        yacht(geo.box,shared.concrete,-2.35,.32,0,2.52,1.13,1.81);
        yacht(geo.box,glass,-1.01,.3,0,.23,.64,1.57);
        yacht(geo.lowCylinder,shared.rim,-2.2,1.48,0,.09,1.46,.09);
        yacht(geo.box,light,-2.19,2.26,0,.26,.22,.3);
      }
    }else{
      for(const a of [1.44,3.53,5.25]){
        const x=Math.cos(a)*(r+15),z=Math.sin(a)*(r+15);
        b.place(geo.stone,cliff,x,-1.6,z,6.7,2.3,6.7,a);
        b.place(geo.cylinder,shared.black,x,.1,z,2.38,2.9,2.38);
        b.place(geo.lowCylinder,wall,x,3.21,z,1.14,7.22,1.14);
        for(const y of [1.2,4.4,6.8])b.place(geo.cylinder,shared.rim,x,y,z,1.32,.27,1.32);
        b.place(geo.cylinder,light,x,7.11,z,1.4,.38,1.4);
        b.place(geo.lowCylinder,shared.black,x,8.05,z,.13,1.83,.13,0,.2);
      }
    }
    for(let i=0;i<62;i++){
      const a=random()*Math.PI*2,d=Math.sqrt(random())*(r-4),x=Math.cos(a)*d,z=Math.sin(a)*d;
      if(spec.cover.some(([cx,cz,cr])=>Math.hypot(x-cx,z-cz)<cr+1))continue;
      b.place(geo.stone,i%3?cliff:sand,x,.09,z,.24+random()*.75,.12+random()*.23,.24+random()*.64,a);
    }
    palms.forEach(([x,z,h],i)=>{
      const tilt=Math.sin(i*1.64)*.14,top=x-Math.sin(tilt)*h;
      b.place(geo.lowCylinder,shared.trunk,(x+top)*.5,h*.49,z,.32,h,.30,0,tilt);
      for(let k=0;k<6;k++)b.place(geo.lowCylinder,weather,x+(top-x)*k/7,h*k/7+.12,z,.325-k*.005,.095,.30,0,tilt);
      for(let j=0;j<8;j++){
        const a=j*Math.PI/4+i*.79;
        b.place(frond,j%2?shared.leaf:shared.leafLit,top,h-.14+(j%2)*.32,z,2.6+(j%2)*.92,1.65,1.33,-a,.08);
      }
      for(let k=0;k<4;k++){
        const a=k*Math.PI/2+i*.28;
        b.place(geo.stone,weather,x+Math.cos(a)*1.1,.13,z+Math.sin(a)*1.1,.34,.25,.46,a);
      }
    });
    for(let i=0;i<30;i++){
      const a=i*Math.PI*2/30,x=Math.cos(a)*(r-4),z=Math.sin(a)*(r-4);
      b.place(geo.box,shared.black,x,.42,z,.44,.85,.44);
      b.place(geo.box,light,x,.93,z,.39,.17,.39);
      b.place(geo.block,shared.line,x,.028,z,1.25,.03,.11,-a+Math.PI/2);
    }
    if(spec.theme==='storm') {
      b.place(geo.cylinder,shared.black,0,-.01,0,10.9,.038,10.9);
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8;
        b.place(geo.block,light,Math.cos(a)*10.5,.06,Math.sin(a)*10.5,1.55,.08,.22,-a+Math.PI/2);
      }
    }
    b.finish(this.map);
    if(art!==1&&art!==2)this.populateDunes(spec,r,art,palms);
  }
  populateDunes(spec,r,art,palms){
    const count=52+palms.length*4;
    const material=new T.MeshStandardMaterial({vertexColors:true,color:art===3?0xb2c399:0xc0b59c,side:T.DoubleSide,roughness:.98});
    const grass=new T.InstancedMesh(grassGeometry,material,count);
    grass.count=0;
    for(let i=0;i<count;i++){
      const a=i*2.39996+art*.86,index=i-52;
      const ruffle=r-6.8-Math.sin(i*1.58)**2*6.5+coastOffset(a,art);
      const cluster=palms[Math.floor(index/4)];
      const x=cluster?cluster[0]+Math.cos(a)*(1.25+index%4*.53):Math.cos(a)*ruffle;
      const z=cluster?cluster[1]+Math.sin(a)*(1.25+index%4*.53):Math.sin(a)*ruffle;
      if(spec.cover.some(([cx,cz,span])=>(x-cx)**2+(z-cz)**2<span**2))continue;
      const scale=.65+Math.sin(i*1.83)**2*.51;
      newObject.position.set(x,.014,z);newObject.rotation.set(0,a,0);newObject.scale.set(scale,scale*.68,scale);
      newObject.updateMatrix();
      grass.setMatrixAt(grass.count++,newObject.matrix);
    }
    grass.receiveShadow=true;
    grass.computeBoundingSphere();
    this.map.add(grass);
    this.map.userData.disposables.push(material);
  }
  createPickup(kind) {
    const root=new T.Group(),display=new T.Group();
    root.add(display);
    const color=new T.MeshStandardMaterial({color:0xffca6a,emissive:0xffca6a,emissiveIntensity:.36,roughness:.37,metalness:.26});
    display.add(pickupArt(kind,color));
    display.scale.setScalar(1.18);
    const ring=new T.Mesh(flatRing,new T.MeshBasicMaterial({color:0xffca6a,transparent:true,opacity:.59,depthWrite:false}));
    ring.scale.setScalar(1.68);ring.position.y=.09;root.add(ring);
    const glow=new T.Mesh(geo.cylinder,new T.MeshBasicMaterial({color:0xffca6a,transparent:true,opacity:.085,depthWrite:false}));
    glow.scale.set(.24,2.8,.24);glow.position.y=1.43;root.add(glow);
    this.map.userData.disposables.push(color,ring.material,glow.material);
    this.map.add(root);
    return {kind,root,display,color,ring,glow};
  }
  worldPoint(clientX,clientY) {
    if(this.cameraMode!=='overhead')return null;
    const rect=this.canvas.getBoundingClientRect();
    this.cursor.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);
    this.ray.setFromCamera(this.cursor,this.camera);
    if(!this.ray.ray.intersectPlane(this.groundPlane,this.temp))return null;
    return {x:this.temp.x,z:this.temp.z};
  }
  project(x,z,y=0){
    this.temp.set(x,y,z).applyMatrix4(this.camera.matrixWorldInverse);
    const visible=this.temp.z < -this.camera.near;
    this.temp.applyMatrix4(this.camera.projectionMatrix);
    return {x:(this.temp.x+1)*this.canvas.clientWidth/2,y:(1-this.temp.y)*this.canvas.clientHeight/2,visible};
  }
  event(e) {
    if(e.type==='shot'&&this.tanks[e.owner])this.tanks[e.owner].flash=.16;
    if(e.type==='hit'&&e.target===0)this.shake=Math.min(.48,this.shake+.22);
    if(e.type==='destroy')this.shake=Math.min(.53,this.shake+.1);
    if(this.mobile||this.reducedMotion)return;
    const strength=e.type==='destroy'?34:e.type==='impact'?21:e.type==='shot'&&e.owner===0?(this.cameraMode==='first'?9:17):0;
    if(strength<=this.blastStrength||Math.hypot(e.x-this.heroX,e.z-this.heroZ)>46)return;
    this.blastStrength=strength;
    this.blast.color.setHex(WEAPONS[e.weapon]?.color??0xffb268);
    this.blast.position.set(e.x,Math.max(1.4,(e.y??1)+.35),e.z);
  }
  setCameraMode(mode) {
    if(!['overhead','first','third'].includes(mode)||mode===this.cameraMode)return;
    this.cameraMode=mode;
    this.camInitialized=false;
  }
  setCameraPitch(pitch) {
    this.cameraPitch=T.MathUtils.clamp(pitch,-.42,.66);
  }
  updateCombatCamera(world,dt,shake) {
    const hero=world.player,first=this.cameraMode==='first';
    const x=Math.cos(hero.yaw),z=Math.sin(hero.yaw);
    let followTilt=.132;
    if(first){
      this.camera.position.set(hero.x+x*.54,3.25+shake*.15,hero.z+z*.54);
    }else{
      let back=15.5;
      for(const [cx,cz,r] of world.obstacles){
        const dx=cx-hero.x,dz=cz-hero.z;
        const along=-dx*x-dz*z,offset=dx*z-dz*x;
        const clearance=r+.68;
        if(along<=0||along>back+clearance||Math.abs(offset)>=clearance)continue;
        back=Math.min(back,Math.max(1.65,along-Math.sqrt(clearance**2-offset**2)));
      }
      const near=(15.5-back)/13.85;
      followTilt+=near*.19;
      this.target.set(hero.x-x*back,7.6-near*2.7+shake*.28,hero.z-z*back);
      if(!this.camInitialized)this.camera.position.copy(this.target);
      else{
        this.camera.position.lerp(this.target,1-Math.exp(-dt*14));
        const {x:cameraX,z:cameraZ}=this.camera.position;
        if(world.obstacles.some(([cx,cz,r])=>(cx-cameraX)**2+(cz-cameraZ)**2<(r+.28)**2)){
          this.camera.position.copy(this.target);
        }
      }
    }
    this.camInitialized=true;
    const forward=first?26:23;
    this.target.copy(this.camera.position).addScaledVector(this.focus.set(x,-Math.tan(this.cameraPitch)-(first?0:followTilt),z),forward);
    this.camera.lookAt(this.target);
  }
  render(world,dt) {
    this.time+=dt;this.ocean.uniforms.clock.value=this.time;
    if(this.mode==='play')this.updateRenderScale(dt);
    if(dt>0&&this.mode==='play'&&this.time>=this.nextShadow){
      this.sun.shadow.needsUpdate=true;
      this.nextShadow=this.time+(this.mobile?.083:.05);
    }
    const hero=world.player;
    this.heroX=hero.x;this.heroZ=hero.z;
    this.blast.intensity=this.blastStrength;
    this.blastStrength*=Math.exp(-dt*17);
    for(const t of world.tanks) {
      const model=this.tanks[t.id];if(!model)continue;
      model.holder.visible=t.alive&&(t.id!==0||this.mode!=='play'||this.cameraMode!=='first');
      if(!t.alive)continue;
      model.holder.position.set(t.x,0,t.z);
      model.body.rotation.y=-t.heading;
      model.turret.rotation.y=-t.yaw;
      model.barrel.rotation.z=t.elev||0;
      model.flash=Math.max(0,model.flash-dt);
      model.barrel.position.x=-model.flash*(t.id?1.5:3.7);
      model.shield.visible=t.shield>0;
      model.shield.material.opacity=t.hit>world.time?.43:.19;
      model.shield.rotation.y=this.time*.25;
      model.marker.material.color.setHex(t.root>world.time?0x85f18c:t.slow>world.time?0x8ce4ff:factionColor(t));
      model.marker.material.opacity=t.id ? .46+t.hp/t.maxHP*.3 : .91;
      model.armor.forEach((panel,i)=>panel.visible=Boolean(t.mods?.armor>i));
      model.boost.visible=Boolean(t.mods?.speed);
      model.boost.material.emissiveIntensity=.58+(t.mods?.speed??0)*.18;
      model.charge.visible=Boolean(t.mods?.power);
    }
    const active=new Set(world.pickups.map(item=>item.id));
    let padsChanged=this.pickupMap.size!==active.size;
    for(const [id,p] of this.pickupMap)if(!active.has(id)){
      p.root.visible=false;
      this.pickupMap.delete(id);
      if(!this.pickupPool.has(p.kind))this.pickupPool.set(p.kind,[]);
      this.pickupPool.get(p.kind).push(p);
    }
    for(const item of world.pickups) {
      let p=this.pickupMap.get(item.id);
      const targetColor=WEAPONS[item.weapon]?.color??PICKUPS[item.kind]?.color??0xd6adff;
      if(!p) {
        padsChanged=true;
        p=this.pickupPool.get(item.kind)?.pop()??this.createPickup(item.kind);this.pickupMap.set(item.id,p);
        p.root.position.set(item.x,0,item.z);p.root.visible=true;
        p.color.color.setHex(targetColor);p.color.emissive.setHex(targetColor);p.ring.material.color.setHex(targetColor);p.glow.material.color.setHex(targetColor);
      }
      p.display.position.y=2+Math.sin(this.time*2.6+item.id)*.24;
      const cameraX=this.camera.position.x-item.x,cameraZ=this.camera.position.z-item.z;
      const horizontalDistance=Math.hypot(cameraX,cameraZ);
      const cameraY=this.camera.position.y-p.display.position.y;
      p.display.scale.setScalar(Math.min(1.18,.34+Math.hypot(horizontalDistance,cameraY)*.096));
      p.display.rotation.set(-Math.atan2(cameraY,horizontalDistance),Math.atan2(cameraX,cameraZ)+Math.sin(this.time*1.8+item.id)*.25,0,'YXZ');
      p.ring.material.opacity=.42+Math.sin(this.time*2.3+item.id)*.1;
    }
    if(padsChanged){
      const pads=this.pickupBases;
      pads.count=0;
      for(const item of world.pickups){
        if(pads.count===pads.instanceMatrix.count)break;
        this.pickupBaseTransform.setPosition(item.x,0,item.z);
        pads.setMatrixAt(pads.count++,this.pickupBaseTransform);
      }
      pads.instanceMatrix.needsUpdate=true;
    }
    const menu=this.mode!=='play';
    const activeCamera=menu?'overhead':this.cameraMode;
    if(this.firstPersonTube){
      this.firstPersonTube.visible=activeCamera==='first'&&hero.alive;
      const recoil=(this.tanks[0]?.flash??0)*3.8;
      this.firstPersonTube.position.set(hero.x-Math.cos(hero.yaw)*recoil,2.12,hero.z-Math.sin(hero.yaw)*recoil);
      this.firstPersonTube.rotation.set(0,-hero.yaw,Math.min(hero.elev||0,.19),'YXZ');
    }
    const fov=activeCamera==='first'?64:activeCamera==='third'?55:42;
    if(this.camera.fov!==fov){
      this.camera.fov=fov;
      this.camera.near=activeCamera==='first'?.07:.15;
      this.camera.updateProjectionMatrix();
    }
    const shake=(this.reducedMotion?0:this.shake)*Math.sin(this.time*65);
    this.shake=Math.max(0,this.shake-dt*1.5);
    if(activeCamera!=='overhead'){
      if(this.camera.view?.enabled)this.camera.clearViewOffset();
      this.updateCombatCamera(world,dt,shake);
      this.drawWorld(world,menu);
      return;
    }
    const portrait=this.camera.aspect<.83;
    const distance=portrait?(menu?1.43:1.04):1;
    const desiredX=menu?hero.x-(portrait?0:4.1):hero.x;
    const desiredZ=hero.z-(menu?(portrait?0:-2.3):6);
    this.target.set(desiredX,menu?(portrait?2.7:1.65):0,desiredZ);
    if(!this.camInitialized){this.center.copy(this.target);this.camInitialized=true;}
    this.center.lerp(this.target,1-Math.exp(-dt*5.7));
    if(menu) {
      this.camera.position.set(this.center.x+9.5*distance,this.center.y+7.2*distance,this.center.z+11.1*distance);
    }else{
      this.camera.position.set(this.center.x+shake,58*distance,this.center.z+42*distance);
    }
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(menu&&portrait)this.camera.setViewOffset(w,h,0,h*.205,w,h);
    else if(this.camera.view?.enabled)this.camera.clearViewOffset();
    this.camera.lookAt(this.center);
    this.drawWorld(world,menu);
  }
  drawWorld(world,menu){
    this.camera.updateMatrixWorld();
    this.updateHealthMarkers(world,menu);
    this.updateTankInstances(world);
    this.sky.position.copy(this.camera.position);
    this.renderer.render(this.scene,this.camera);
  }
  updateHealthMarkers(world,menu) {
    const [back,fill]=this.enemyHealth,marker=this.healthMarker;
    let count=0;
    if(!menu)for(const tank of world.tanks){
      if(!tank.alive||tank.id===0)continue;
      const health=Math.max(.035,tank.hp/tank.maxHP);
      marker.position.set(tank.x,3.71,tank.z);
      marker.quaternion.copy(this.camera.quaternion);
      const scale=Math.min(1,marker.position.distanceTo(this.camera.position)*.032);
      marker.scale.set(3.05*scale,.26*scale,1);
      marker.updateMatrix();back.setMatrixAt(count,marker.matrix);
      marker.translateX(-1.38*scale*(1-health));marker.translateZ(.02);
      marker.scale.set(2.76*health*scale,.14*scale,1);marker.updateMatrix();fill.setMatrixAt(count,marker.matrix);
      fill.setColorAt(count,this.healthColor.setHex(factionColor(tank)));
      count++;
    }
    back.count=fill.count=count;
    back.instanceMatrix.needsUpdate=fill.instanceMatrix.needsUpdate=true;
    if(fill.instanceColor)fill.instanceColor.needsUpdate=true;
  }
  get stats() {
    const {render,memory}=this.renderer.info;
    return {calls:render.calls,triangles:render.triangles,geometries:memory.geometries,textures:memory.textures,dpr:this.renderer.getPixelRatio()};
  }
}
