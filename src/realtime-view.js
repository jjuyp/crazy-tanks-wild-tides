import * as T from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {createBlackRedTank} from './black-red-tank.js';
import {ARENAS,LEVELS,WEAPONS} from './realtime-data.js';
import {PICKUPS} from './realtime-world.js';

const PALETTE={
  easy:{sand:0xc7a679,earth:0x807057,route:0xa48363,sea:0x147a85,foam:0x9ddacf,mist:0x709ba1,roof:0xb57a58,signal:0xffb875},
  normal:{sand:0x827157,earth:0x51443c,route:0x524442,sea:0x235d68,foam:0x89b1a4,mist:0x638089,roof:0x8c4f37,signal:0xff9651},
  hard:{sand:0x53536e,earth:0x343b51,route:0x333950,sea:0x213857,foam:0x799bcb,mist:0x515a7e,roof:0x424960,signal:0x89adff},
  custom:{sand:0xa7b399,earth:0x536472,route:0x65766e,sea:0x207d86,foam:0x98e0d1,mist:0x649d9c,roof:0x60837e,signal:0x83e5ce},
};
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
};
const flatRing=geo.ring.clone().rotateX(-Math.PI/2);
const newObject=new T.Object3D();
function frondGeometry(){
  const positions=[];
  for(let i=0;i<9;i++){
    const f=i/8;
    const curve=Math.sin(f*2.8)*.54-f*f*.38;
    const w=Math.sin(f*Math.PI)**.75*.34;
    positions.push(f,curve,0,f,curve-.13,w,f,curve-.13,-w);
  }
  const indices=[];
  for(let k=0;k<24;k+=3)indices.push(k,k+1,k+3,k+1,k+4,k+3,k,k+3,k+2,k+2,k+3,k+5);
  const result=new T.BufferGeometry();
  result.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  result.setIndex(indices);result.computeVertexNormals();
  return result;
}
const frond=frondGeometry();
shared.leaf.side=shared.leafLit.side=T.DoubleSide;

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
}

function surface(palette,radius) {
  const material=standard(palette.sand,.95,.03);
  material.onBeforeCompile=shader=>{
    shader.uniforms.surfaceRadius={value:radius};
    shader.uniforms.roadTint={value:new T.Color(palette.route)};
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 landPos;');
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlandPos = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
varying vec3 landPos;
uniform float surfaceRadius;
uniform vec3 roadTint;
float cells(vec2 p) {return fract(sin(dot(p,vec2(91.7,173.3)))*43758.5453);}
float grain(vec2 p) { vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
return mix(mix(cells(i),cells(i+vec2(1,0)),f.x),mix(cells(i+vec2(0,1)),cells(i+1.),f.x),f.y); }`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
vec2 p=landPos.xz;
float d=length(p);
float n=grain(p*.35)*.55+grain(p*2.8)*.3+grain(p*8.)*.15;
float lane=1.-smoothstep(2.2,4.4,abs(p.x*.75+p.y*.6+sin(p.y*.09)*2.));
float lane2=1.-smoothstep(2.,4.,abs(p.x*.25-p.y+11.));
float road=max(lane,lane2)*(1.-smoothstep(surfaceRadius-22.,surfaceRadius-4.,d));
diffuseColor.rgb=mix(diffuseColor.rgb,roadTint,road*.8)*(0.79+n*.44);
float shore=smoothstep(surfaceRadius-9.,surfaceRadius-1.,d);
diffuseColor.rgb*=1.+shore*.16;
float stripe=(1.-smoothstep(.20,.44,abs(p.x*.75+p.y*.6+sin(p.y*.09)*2.))) * step(.68,fract(p.y*.16))*(1.-shore);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.39,.33,.22),stripe*.35);
float twin=abs(abs(p.x*.75+p.y*.6+sin(p.y*.09)*2.)-3.5);
float tire=(1.-smoothstep(.05,.21,twin))*road;
diffuseColor.rgb*=1.-tire*.29;
float dust=grain(p*.088)*grain(p*.123+13.);
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.58,smoothstep(.28,.63,dust)*.52);
`);
  };
  material.customProgramCacheKey=()=>String(radius)+'/'+palette.sand;
  return material;
}

function oceanMaterial(palette,radius) {
  return new T.ShaderMaterial({
    uniforms:{clock:{value:0},base:{value:new T.Color(palette.sea)},foam:{value:new T.Color(palette.foam)},radius:{value:radius}},
    vertexShader:`varying vec3 wp;void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`,
    fragmentShader:`varying vec3 wp;uniform float clock;uniform vec3 base;uniform vec3 foam;uniform float radius;
void main(){vec2 p=wp.xz;float r=length(p);float a=sin(p.x*.19+p.y*.27-clock*.42),b=sin(p.x*.56-p.y*.18+clock*.749);
float ridge=pow(max(0.,a*.54+b*.46),8.);float wave=sin(r*.85+p.x*.095+clock*1.15);
float coast=1.-smoothstep(radius+.5,radius+12.,r);float surf=(.35+pow(max(0.,wave),7.)*.52)*coast;
vec3 col=mix(base*.63,base*1.54,.46+a*.11+b*.06+ridge*.22);
col=mix(col,foam,surf*.62);float gleam=pow(max(0.,sin(p.x*.12+p.y*.04+clock*.15)*b),14.);col+=.07*gleam;
gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  });
}

function enemyModel(index) {
  const root=new T.Group(),body=new T.Group(),turret=new T.Group(),barrel=new T.Group();
  root.add(body,turret);turret.position.y=1.72;turret.add(barrel);
  const b=new Batches(), top=new Batches(), tube=new Batches(), color=[shared.enemy1,shared.enemy2,shared.enemy3][index%3];
  for(const z of [-1.45,1.45]){
    b.place(geo.box,shared.wheel,0,.62,z,5.1,1.45,1.02);
    b.place(geo.box,color,0,1.31,z,5.3,.46,1.1);
    for(let i=0;i<5;i++)b.place(geo.lowCylinder,shared.rim,-1.7+i*.85,.59,z*1.4,.38,.14,.38,0,0,Math.PI/2);
  }
  b.place(geo.box,shared.black,0,1.14,0,5.02,1.01,3.28);
  b.place(geo.box,color,.82,1.56,0,3.32,.54,3.05,0,-.1);
  b.place(geo.box,shared.rim,2.48,1.1,0,.18,.53,2.6);
  top.place(geo.lowCylinder,color,-.44,.22,0,1.35,1.19,1.24,Math.PI/9);
  top.place(geo.lowCylinder,shared.hatch,-.61,.86,0,.74,.19,.74);
  top.place(geo.box,shared.black,.6,.2,0,1.46,.74,.95);
  if(index%3===0){
    for(const z of [-.92,.92])top.place(geo.box,shared.brass,-.35,.72,z,1.7,.36,.25);
  }else if(index%3===1){
    top.place(geo.box,shared.rim,-1.14,.64,0,1,.38,1.75);
    top.place(geo.lowCylinder,shared.brass,-1.32,1.25,.52,.1,1.08,.1,0,-.22);
  }else{
    for(const z of [-.86,.86]){
      top.place(geo.box,shared.black,-.26,.65,z,1.45,.54,.39);
      top.place(geo.box,shared.brass,-.26,.96,z,1.32,.12,.29);
    }
  }
  tube.place(geo.cylinder,shared.rim,1.77,.2,0,.19,2.9,.19,0,Math.PI/2);
  tube.place(geo.cylinder,color,3,.2,0,.28,.55,.28,0,Math.PI/2);
  b.finish(body);top.finish(turret);tube.finish(barrel);
  return {root,body,turret,barrel};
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
    this.camInitialized=false;
    this.map=null;
    this.tanks=[];
    this.pickupMap=new Map();
    this.pickupPool=[];
    this.mode='menu';
    this.time=0;
    this.shake=0;
    this.mobile=false;
    const room=new RoomEnvironment(),pmrem=new T.PMREMGenerator(this.renderer);
    this.env=pmrem.fromScene(room,.04);
    room.dispose();pmrem.dispose();this.scene.environment=this.env.texture;this.scene.environmentIntensity=.72;
    this.hemi=new T.HemisphereLight(0xf6f0da,0x647380,2.1);this.scene.add(this.hemi);
    this.sun=new T.DirectionalLight(0xffe2aa,3.25);
    this.sun.position.set(40,82,28);this.sun.castShadow=true;
    Object.assign(this.sun.shadow.camera,{left:-77,right:77,top:70,bottom:-70,near:2,far:200});
    this.sun.shadow.bias=-.0004;this.sun.shadow.normalBias=.12;
    this.sun.shadow.mapSize.set(1024,1024);this.scene.add(this.sun);
    const rim=new T.DirectionalLight(0x92d6ef,1.45);rim.position.set(-28,22,-50);this.scene.add(rim);
    this.canvas=this.renderer.domElement;this.canvas.setAttribute('aria-label','3D 坦克戰場');
    host.append(this.canvas);
    this.resize();
    new ResizeObserver(()=>this.resize()).observe(host);
  }
  resize() {
    const w=this.canvas.parentElement.clientWidth,h=this.canvas.parentElement.clientHeight;
    if(!w||!h)return;
    this.mobile=w<760||h<520;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,this.mobile?1.15:1.55));
    this.renderer.setSize(w,h,false);this.camera.aspect=w/h;this.camera.updateProjectionMatrix();
  }
  setArena(id,tanks,mode='play') {
    if(this.map) {
      this.scene.remove(this.map);
      this.map.traverse(object=>{if(object.isInstancedMesh)object.dispose();});
      for(const item of this.map.userData.disposables)item.dispose();
    }
    this.map=new T.Group();this.map.userData.disposables=[];
    this.pickupMap.clear();this.pickupPool=[];this.scene.add(this.map);
    this.mode=mode;this.camInitialized=false;
    const spec=ARENAS[id],palette=PALETTE[id],r=LEVELS[id].size;
    this.scene.background=new T.Color(palette.mist);this.scene.fog=new T.FogExp2(palette.mist,.0035);
    this.hemi.color.setHex(id==='hard'?0xc3d1ee:0xfdf2d5);
    this.sun.color.setHex(id==='hard'?0xc5b9f8:0xffe2aa);
    const terrainM=surface(palette,r),oceanM=oceanMaterial(palette,r);
    const g=new T.CylinderGeometry(r,r+4,3,100,1);
    const terrain=new T.Mesh(g,terrainM);terrain.position.y=-1.5;terrain.receiveShadow=true;this.map.add(terrain);
    const cliffG=new T.CylinderGeometry(r+.5,r+7,7,75,1,true),cliffM=standard(palette.earth);
    const cliff=new T.Mesh(cliffG,cliffM);cliff.position.y=-4.8;this.map.add(cliff);
    const waterG=new T.PlaneGeometry(1800,1800),water=new T.Mesh(waterG,oceanM);
    water.rotation.x=-Math.PI/2;water.position.y=-2.35;this.map.add(water);this.ocean=oceanM;
    this.map.userData.disposables.push(g,cliffG,waterG,terrainM,oceanM,cliffM);
    this.populate(spec,r,palette,mode);
    const markerGeometry=new T.PlaneGeometry(1,1);
    const markerBg=new T.MeshBasicMaterial({color:0x171a22,transparent:true,opacity:.94});
    const markerFg=new T.MeshBasicMaterial({color:0xffffff});
    this.enemyHealth=[markerBg,markerFg].map(material=>{
      const mesh=new T.InstancedMesh(markerGeometry,material,tanks.length);
      mesh.frustumCulled=false;mesh.renderOrder=4;this.map.add(mesh);return mesh;
    });
    this.map.userData.disposables.push(markerGeometry,markerBg,markerFg);
    this.tanks=tanks.map(t=>{
      const model=t.id?enemyModel(t.id):createBlackRedTank();
      if(!t.id) {
        model.root.scale.setScalar(.52);
        model.body.position.y=1.68;model.turret.position.y=4.04;
      }
      const holder=new T.Group();holder.add(model.root);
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
      const marker=new T.Mesh(flatRing,new T.MeshBasicMaterial({color:t.id?0xf88773:0xffd88c,transparent:true,opacity:t.id?.7:.91,depthWrite:false}));
      marker.scale.setScalar(t.id?2.8:3.35);marker.position.y=.055;holder.add(marker);
      const shadow=new T.Mesh(new T.CircleGeometry(1,22).rotateX(-Math.PI/2),new T.MeshBasicMaterial({color:0x241e21,transparent:true,opacity:.21,depthWrite:false}));
      shadow.scale.set(3.3,1,2.5);shadow.position.y=.024;holder.add(shadow);
      this.map.userData.disposables.push(wearM,shield.material,marker.material,shadow.geometry,shadow.material,boost.material,charge.material);
      this.map.add(holder);
      return {...model,holder,shield,armor,boost,charge,marker,flash:0};
    });
  }
  populate(spec,r,palette,mode) {
    const b=new Batches(),wall=standard(palette.roof,.55,.28),light=new T.MeshStandardMaterial({color:palette.signal,emissive:palette.signal,emissiveIntensity:.58});
    const cliff=standard(palette.earth), sand=standard(palette.sand);
    this.map.userData.disposables.push(wall,light,cliff,sand);
    let rng=3492+r*21;const random=()=>((rng=Math.imul(rng,1664525)+1013904223|0)>>>0)/4294967296;
    for(let i=0;i<130;i++){
      const a=random()*Math.PI*2,d=r+random()*3.9;
      b.place(geo.stone,i%3?cliff:sand,Math.cos(a)*d,-1.65,Math.sin(a)*d,1+random()*3,1+random()*1.15,1+random()*2,a,.3);
    }
    for(let i=0;i<15;i++){
      const a=i*.45,d=105+random()*145,x=Math.cos(a)*d,z=Math.sin(a)*d,m=6+random()*15;
      b.place(geo.stone,cliff,x,-3,z,m,2.7+random()*5,m*.66,a);
      b.place(geo.stone,sand,x+m*.14,-.2,z,m*.78,2.75,m*.57,-a);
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
      } else if (spec.theme==='refinery') {
        b.place(geo.cylinder,shared.concrete,x,.21,z,d*.88,.42,d*.88);
        b.place(geo.cylinder,wall,x,2.22,z,d*.73,4,d*.73);
        for(const y of [.52,1.35,3.75,4.4])b.place(geo.cylinder,shared.black,x,y,z,d*.76,.2,d*.76);
        b.place(geo.cylinder,shared.rim,x,4.39,z,d*.58,.19,d*.58);
        b.place(geo.cylinder,shared.rim,x+d*.22,4.75,z,.46,.54,.46);
        b.place(geo.box,light,x,2.34,z+d*.74,d*.45,.16,.3);
        for(let j=0;j<5;j++)b.place(geo.block,shared.brass,x+d*.55+j*.1,.62+j*.67,z+d*.58,1.2,.12,.14);
      } else if(spec.theme==='storm'){
        b.place(geo.cylinder,shared.concrete,x,.46,z,d*.79,.92,d*.79);
        b.place(geo.lowCylinder,wall,x,2.8,z,d*.47,4.2,d*.47);
        b.place(geo.cylinder,shared.black,x,4.5,z,d*.5,.41,d*.5);
        b.place(geo.diamond,light,x,5.1,z,d*.23,2.35,d*.23);
        for(let j=0;j<4;j++){
          const a=j*Math.PI/2;
          b.place(geo.box,shared.rim,x+Math.cos(a)*d*.43,3.1,z+Math.sin(a)*d*.43,.46,3.75,.47,-a,.23);
          b.place(geo.box,light,x+Math.cos(a)*d*.45,1.16,z+Math.sin(a)*d*.45,.43,.2,.43);
        }
      } else {
        b.place(geo.stone,cliff,x,1.65,z,d*.83,2.55,d*.8,i,.17);
        b.place(geo.stone,sand,x-d*.49,.9,z+d*.28,d*.43,1.52,d*.47,-i);
        b.place(geo.stone,sand,x+d*.35,2.05,z-d*.22,d*.43,1.43,d*.48,i*.3);
      }
      for(let j=0;j<9;j++){
        const a=j*2.41,range=d*(.68+random()*.29);
        b.place(geo.stone,cliff,x+Math.cos(a)*range,.21,z+Math.sin(a)*range,.4+random(),.33+random()*.4,.5,a);
      }
    });
    for(let i=0;i<62;i++){
      const a=random()*Math.PI*2,d=Math.sqrt(random())*(r-4),x=Math.cos(a)*d,z=Math.sin(a)*d;
      if(spec.cover.some(([cx,cz,cr])=>Math.hypot(x-cx,z-cz)<cr+1))continue;
      b.place(geo.stone,i%3?cliff:sand,x,.09,z,.24+random()*.75,.12+random()*.23,.24+random()*.64,a);
      if(i%3||spec.theme==='storm'||(mode==='menu'&&Math.hypot(x-spec.start[0],z-spec.start[1])<16))continue;
      const h=3.5+random()*2;
      b.place(geo.lowCylinder,shared.trunk,x,h*.5,z,.25,h,.25,0,.12);
      for(let j=0;j<6;j++){
        const a=j*Math.PI/3+i;
        b.place(frond,j%2?shared.leaf:shared.leafLit,x,h,z,2.6+(j%2)*.72,1.58,1.09,-a);
      }
    }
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
  }
  createPickup() {
    const root=new T.Group(),display=new T.Group();
    root.add(display);
    const color=new T.MeshStandardMaterial({color:0xffca6a,emissive:0xffca6a,emissiveIntensity:.26,roughness:.34,metalness:.38});
    const jewel=new T.Mesh(geo.diamond,color),coin=new T.Mesh(geo.lowCylinder,color),coinRim=new T.Mesh(geo.lowCylinder,shared.black),crate=new T.Mesh(geo.box,shared.black);
    jewel.scale.set(.78,1.1,.78);coin.scale.set(1.05,.24,1.05);coin.rotation.x=Math.PI/2;
    coinRim.scale.set(1.19,.18,1.19);coinRim.rotation.x=Math.PI/2;
    crate.scale.set(1.74,1.05,1.28);display.add(jewel,coinRim,coin,crate);
    const ring=new T.Mesh(flatRing,new T.MeshBasicMaterial({color:0xffca6a,transparent:true,opacity:.59,depthWrite:false}));
    ring.scale.setScalar(1.92);ring.position.y=.09;root.add(ring);
    const glow=new T.Mesh(geo.cylinder,new T.MeshBasicMaterial({color:0xffca6a,transparent:true,opacity:.085,depthWrite:false}));
    glow.scale.set(.49,4,.49);glow.position.y=2;root.add(glow);
    this.map.userData.disposables.push(color,ring.material,glow.material);
    this.map.add(root);
    return {root,display,color,jewel,coin,coinRim,crate,ring,glow};
  }
  worldPoint(clientX,clientY) {
    const rect=this.canvas.getBoundingClientRect();
    this.cursor.set((clientX-rect.left)/rect.width*2-1,-(clientY-rect.top)/rect.height*2+1);
    this.ray.setFromCamera(this.cursor,this.camera);
    if(!this.ray.ray.intersectPlane(this.groundPlane,this.temp))return null;
    return {x:this.temp.x,z:this.temp.z};
  }
  project(x,z,y=0){
    this.temp.set(x,y,z).project(this.camera);
    return {x:(this.temp.x+1)*this.canvas.clientWidth/2,y:(1-this.temp.y)*this.canvas.clientHeight/2};
  }
  event(e) {
    if(e.type==='shot'&&this.tanks[e.owner])this.tanks[e.owner].flash=.16;
    if(e.type==='hit'&&e.target===0)this.shake=Math.min(.48,this.shake+.22);
    if(e.type==='destroy')this.shake=Math.min(.53,this.shake+.1);
  }
  render(world,dt) {
    this.time+=dt;this.ocean.uniforms.clock.value=this.time;
    const hero=world.player;
    for(const t of world.tanks) {
      const model=this.tanks[t.id];if(!model)continue;
      model.holder.visible=t.alive;
      if(!t.alive)continue;
      model.holder.position.set(t.x,0,t.z);
      model.body.rotation.y=-t.heading;
      model.turret.rotation.y=-t.yaw;
      model.barrel.rotation.z=t.elev||0;
      model.flash=Math.max(0,model.flash-dt);
      model.barrel.position.x=-model.flash*(t.id?1.5:3.7);
      model.shield.visible=t.shield>0||t.hit>world.time;
      model.shield.material.color.setHex(t.shield>0?0x66dffc:0xff754b);
      model.shield.material.opacity=t.hit>world.time?.43:.19;
      model.shield.rotation.y=this.time*.25;
      model.marker.material.color.setHex(t.root>world.time?0x85f18c:t.slow>world.time?0x8ce4ff:t.id?0xf88773:0xffd88c);
      model.marker.material.opacity=t.id ? .46+t.hp/t.maxHP*.3 : .91;
      model.armor.forEach((panel,i)=>panel.visible=Boolean(t.mods?.armor>i));
      model.boost.visible=Boolean(t.mods?.speed);
      model.boost.material.emissiveIntensity=.58+(t.mods?.speed??0)*.18;
      model.charge.visible=Boolean(t.mods?.power);
    }
    const active=new Set(world.pickups.map(item=>item.id));
    for(const [id,p] of this.pickupMap)if(!active.has(id)){p.root.visible=false;this.pickupMap.delete(id);this.pickupPool.push(p);}
    for(const item of world.pickups) {
      let p=this.pickupMap.get(item.id);
      const targetColor=item.weapon?WEAPONS[item.weapon].color:PICKUPS[item.kind].color;
      if(!p) {
        p=this.pickupPool.pop()??this.createPickup();this.pickupMap.set(item.id,p);
        p.root.position.set(item.x,0,item.z);p.root.visible=true;
        p.color.color.setHex(targetColor);p.color.emissive.setHex(targetColor);p.ring.material.color.setHex(targetColor);p.glow.material.color.setHex(targetColor);
        p.jewel.visible=item.kind!=='coin';p.coin.visible=p.coinRim.visible=item.kind==='coin';p.crate.visible=['repair','armor','ammo'].includes(item.kind);
      }
      p.display.position.y=1.55+Math.sin(this.time*2.6+item.id)*.27;
      p.display.rotation.y=this.time*1.2+item.id;
      p.ring.material.opacity=.42+Math.sin(this.time*2.3+item.id)*.1;
    }
    const menu=this.mode!=='play';
    const portrait=this.camera.aspect<.83;
    const distance=portrait?(menu?1.43:1.04):1;
    const desiredX=menu?hero.x-(portrait?0:4.1):hero.x;
    const desiredZ=hero.z-(menu?(portrait?0:-2.3):6);
    this.target.set(desiredX,menu?(portrait?2.7:1.65):0,desiredZ);
    if(!this.camInitialized){this.center.copy(this.target);this.camInitialized=true;}
    this.center.lerp(this.target,1-Math.exp(-dt*5.7));
    const shake=(matchMedia('(prefers-reduced-motion: reduce)').matches?0:this.shake)*Math.sin(this.time*65);
    this.shake=Math.max(0,this.shake-dt*1.5);
    if(menu) {
      this.camera.position.set(this.center.x+9.5*distance,this.center.y+7.2*distance,this.center.z+11.1*distance);
    }else{
      this.camera.position.set(this.center.x+shake,58*distance,this.center.z+42*distance);
    }
    const w=this.canvas.clientWidth,h=this.canvas.clientHeight;
    if(menu&&portrait)this.camera.setViewOffset(w,h,0,h*.205,w,h);
    else if(this.camera.view?.enabled)this.camera.clearViewOffset();
    this.camera.lookAt(this.center);
    this.updateHealthMarkers(world,menu);
    this.renderer.render(this.scene,this.camera);
  }
  updateHealthMarkers(world,menu) {
    const [back,fill]=this.enemyHealth,marker=this.healthMarker;
    let count=0;
    if(!menu)for(const tank of world.enemies){
      if(!tank.alive)continue;
      const health=Math.max(.035,tank.hp/tank.maxHP);
      marker.position.set(tank.x,4.2,tank.z);
      marker.quaternion.copy(this.camera.quaternion);
      marker.scale.set(3.35,.29,1);
      marker.updateMatrix();back.setMatrixAt(count,marker.matrix);
      marker.translateX(-1.5*(1-health));marker.translateZ(.02);
      marker.scale.set(3*health,.15,1);marker.updateMatrix();fill.setMatrixAt(count,marker.matrix);
      fill.setColorAt(count,new T.Color([0xeab06b,0x87d5f2,0xf49a9e][tank.role]));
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
