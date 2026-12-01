import * as T from 'three';
import {WEAPONS} from './realtime-data.js';
import {PICKUPS} from './realtime-world.js';

const TWO_PI = 2 * Math.PI;
const UP = new T.Vector3(0, 1, 0);
const GOLD = 0xffbb5d;
const WHITE = 0xfff0cf;
const SOOT = 0x28212a;
const TRACER_EDGE = 0x25232c;
const SHELL_EDGE = 0x382e26;
const SHELL_LIT = 0xffb858;
const EFFECT_COUNT = 80;
const DURATIONS = {shot:.41, impact:1.05, hit:.31, arc:.38, destroy:2.8, warning:1.2, pickup:.85,spawn:1.15};
const IMPACT_DURATIONS = {fire:1.32,ice:1.42,thunder:.82,void:1.28,time:1.16,vine:1.48,acid:1.25,plasma:.67,ricochet:.57,meteor:1.33,shockwave:.91};
const WARM_CINDER = 0x793225;
const FROST_RIM = 0x216784;
const BOLT_RIM = 0x51346e;
const LEAF_RIM = 0x205742;
const FACETED_SHELLS = new Set(['ice','void','time','vine','cluster','prism']);
const PRISM_COLORS = [0xff747d,0x77fef0,0xbfa0ff];
const mix = (a, b, t) => a + (b - a) * t;
const saturate = v => Math.min(1, Math.max(v, 0));
const envelope = (t, onset) => Math.min(1, t / onset) * (1 - t);
const easeOut = t => 1 - (1 - t) ** 3;
const noise = n => {
  const f = Math.sin(n * 17.4943 + 37.1) * 43941.143;
  return f - Math.floor(f);
};

function crescent() {
  const shape = new T.Shape();
  shape.moveTo(-1, 0);
  shape.bezierCurveTo(-.62, 1.06, .62, 1.06, 1, 0);
  shape.bezierCurveTo(.45, .47, -.45, .47, -1, 0);
  return new T.ExtrudeGeometry(shape, {depth:.18, bevelEnabled:false, curveSegments:12});
}

function softSmoke() {
  const width = 48, pixels = new Uint8Array(width * width * 4);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const r = Math.hypot(x / width * 2 - 1, y / width * 2 - 1);
      const i = (y * width + x) * 4;
      pixels[i] = pixels[i + 1] = pixels[i + 2] = 255;
      pixels[i + 3] = Math.round(255 * saturate(1 - r) ** 1.85 * (.83 + .17 * noise(x * .8 + y * 3.4)));
    }
  }
  const texture = new T.DataTexture(pixels, width, width);
  texture.magFilter = texture.minFilter = T.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function makeBatch(parent, geometry, capacity, mode = 'add', map = null) {
  const alpha = new T.InstancedBufferAttribute(new Float32Array(capacity), 1);
  alpha.setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('effectAlpha', alpha);
  const material = new T.MeshBasicMaterial({
    color:0xffffff, side:T.DoubleSide, transparent:true, depthWrite:false, forceSinglePass:true,
    blending:mode === 'add' ? T.AdditiveBlending : T.NormalBlending, map,
    toneMapped:mode !== 'add',
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float effectAlpha; varying float vEffectAlpha;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEffectAlpha = effectAlpha;');
    shader.fragmentShader = 'varying float vEffectAlpha;\n' +
      shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vEffectAlpha;');
  };
  const mesh = new T.InstancedMesh(geometry, material, capacity);
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.count = 0;
  mesh.frustumCulled = false;
  mesh.renderOrder = mode === 'add' ? 8 : 5;
  parent.add(mesh);
  return {mesh, alpha, capacity, next:0};
}

export class CombatVFX {
  constructor(scene) {
    this.root = new T.Group();
    this.root.name = 'Combat VFX';
    scene.add(this.root);
    this.smokeTexture = softSmoke();
    this.batches = {
      orb:makeBatch(this.root, new T.IcosahedronGeometry(1, 1), 255),
      gem:makeBatch(this.root, new T.OctahedronGeometry(1), 255),
      shard:makeBatch(this.root, new T.TetrahedronGeometry(1), 380),
      rail:makeBatch(this.root, new T.CylinderGeometry(.55, 1, 1, 5), 385),
      railShadow:makeBatch(this.root, new T.CylinderGeometry(.58, 1, 1, 5), 180, 'normal'),
      plank:makeBatch(this.root, new T.BoxGeometry(1, 1, 1), 220),
      arc:makeBatch(this.root, crescent(), 100),
      band:makeBatch(this.root, new T.RingGeometry(.85, 1, 40).rotateX(-Math.PI / 2), 130),
      glyph:makeBatch(this.root, new T.RingGeometry(.9, 1, 6).rotateX(-Math.PI / 2), 125),
      floor:makeBatch(this.root, new T.CircleGeometry(1, 32).rotateX(-Math.PI / 2), 115, 'normal'),
      dark:makeBatch(this.root, new T.IcosahedronGeometry(1, 1), 140, 'normal'),
      mist:makeBatch(this.root, new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), 216, 'normal', this.smokeTexture),
    };
    this.batchList = Object.values(this.batches);
    this.effects = Array.from({length:EFFECT_COUNT}, () => ({type:null}));
    this.tracks = Array.from({length:60}, () => ({expires:0,x:0,z:0,heading:0}));
    this.trackCursor = 0;
    this.nextTrack = 0;
    this.vector = new T.Vector3();
    this.pose = new T.Object3D();
    this.color = new T.Color();
    this.time = 0;
    this.cursor = 0;
    this.sequence = 0;
    this.reduced = false;
  }

  setReducedMotion(active) { this.reduced = Boolean(active); }

  reset() {
    for (const e of this.effects) e.type = null;
    for (const track of this.tracks) track.expires=0;
    for (const b of this.batchList) b.next = b.mesh.count = 0;
    this.trackCursor = this.nextTrack = 0;
    this.cursor = this.sequence = this.time = 0;
  }

  dispose() {
    this.root.removeFromParent();
    for (const b of this.batchList) {
      b.mesh.dispose();
      b.mesh.geometry.dispose();
      b.mesh.material.dispose();
    }
    this.smokeTexture.dispose();
  }

  trigger(event) {
    const weaponDuration = event.type === 'impact' ? IMPACT_DURATIONS[event.weapon] : undefined;
    const duration = event.type === 'warning' && event.duration > 0 ? event.duration : (weaponDuration ?? DURATIONS[event.type]);
    if (!duration) return;
    // Persistent fields communicate small ticks through their own animation.
    // Keep the event pool available for discrete hits and shield deflections.
    if (event.type === 'hit' && event.absorbed < 1 && event.value < 4) return;
    const effect = this.effects[this.cursor];
    this.cursor = (this.cursor + 1) % EFFECT_COUNT;
    effect.type = event.type;
    effect.weapon = event.weapon ?? 'shell';
    effect.owner = event.owner;
    effect.kind = event.kind;
    effect.heading = this.viewer?.heading ?? 0;
    effect.x = event.x;
    effect.y = event.y ?? .3;
    effect.z = event.z;
    effect.angle = event.angle ?? 0;
    effect.absorbed = event.absorbed ?? 0;
    effect.value = event.value ?? 0;
    effect.target = event.target;
    effect.ex = event.end?.x ?? event.x;
    effect.ey = event.end?.y ?? effect.y;
    effect.ez = event.end?.z ?? event.z;
    effect.seed = ++this.sequence;
    effect.age = 0;
    effect.duration = duration;
  }

  place(batch, x, y, z, sx, sy, sz, color, alpha, rx = 0, ry = 0, rz = 0) {
    if (batch.next === batch.capacity || alpha <= .004) return;
    const index = batch.next++;
    this.pose.position.set(x, y, z);
    this.pose.scale.set(sx, sy, sz);
    this.pose.rotation.set(rx, ry, rz);
    this.pose.updateMatrix();
    batch.mesh.setMatrixAt(index, this.pose.matrix);
    batch.mesh.setColorAt(index, this.color.setHex(color));
    batch.alpha.array[index] = alpha;
  }

  segment(batch, ax, ay, az, bx, by, bz, width, color, alpha) {
    if (batch.next === batch.capacity || alpha <= .004) return;
    this.vector.set(bx-ax,by-ay,bz-az);
    const distance = this.vector.length();
    if (distance < .001) return;
    const index = batch.next++;
    this.pose.position.set((ax+bx)*.5,(ay+by)*.5,(az+bz)*.5);
    this.pose.scale.set(width,distance,width);
    this.pose.quaternion.setFromUnitVectors(UP,this.vector.multiplyScalar(1/distance));
    this.pose.updateMatrix();
    batch.mesh.setMatrixAt(index,this.pose.matrix);
    batch.mesh.setColorAt(index,this.color.setHex(color));
    batch.alpha.array[index] = alpha;
  }

  lightning(x, y, z, ex, ey, ez, seed, alpha, color, width = .18) {
    const b = this.batches.rail;
    const steps = this.reduced ? 6 : 8;
    const jiggle = Math.min(1.8, Math.hypot(ex-x,ey-y,ez-z)*.14);
    let px=x,py=y,pz=z;
    for(let i=1;i<=steps;i++) {
      const t=i/steps, fade=Math.sin(Math.PI*t)*jiggle;
      const offset=seed+i*33.3+(this.reduced?0:Math.floor(this.time*24))*4.2;
      const nx=mix(x,ex,t)+(noise(offset)-.5)*fade;
      const ny=mix(y,ey,t)+(noise(offset+61)-.5)*fade;
      const nz=mix(z,ez,t)+(noise(offset+19)-.5)*fade;
      if(width>=.09)this.segment(this.batches.railShadow,px,py,pz,nx,ny,nz,width*2.6,BOLT_RIM,alpha*.63);
      this.segment(b,px,py,pz,nx,ny,nz,width*1.75,color,alpha*.57);
      this.segment(b,px,py,pz,nx,ny,nz,width,0xece4ff,alpha);
      if (i%3===0 && !this.reduced) this.segment(b,nx,ny,nz,nx+fade*.65,ny+fade*.52,nz-fade*.65,width*.66,color,alpha*.6);
      px=nx;py=ny;pz=nz;
    }
  }

  projectile(p, friendly) {
    const b=this.batches, w=WEAPONS[p.weapon], {x,y,z,vx,vy,vz}=p;
    const spin=(this.reduced?0:this.time*7)+p.id;
    const angle=Math.atan2(vz,vx);
    const life=p.child ? .55 : 1;
    const size=life*(p.weapon==='meteor'?1.28:p.weapon==='plasma'?.78:.53);
    const ricochet=p.weapon==='ricochet';
    const tail = p.weapon==='plasma'?.106:p.weapon==='meteor'?.115:ricochet?.028:.047;
    const core = FACETED_SHELLS.has(p.weapon) ? b.gem : b.orb;
    const standard = p.weapon === 'shell';
    const edge = standard ? SHELL_EDGE : TRACER_EDGE;
    const hue = standard ? (p.owner === 0 ? SHELL_LIT : friendly ? 0x6eeaff : 0xff6c55) : w.color;
    const isRail = p.weapon === 'plasma' || standard;
    this.segment(b.railShadow,x-vx*tail,y-vy*tail,z-vz*tail,x,y,z,size*.74,edge,.94);
    this.segment(b.railShadow,x-vx*tail*.91,y-vy*tail*.91,z-vz*tail*.91,x,y,z,size*.48,hue,.92);
    this.segment(b.rail,x-vx*tail*.40,y-vy*tail*.40,z-vz*tail*.40,x,y,z,size*.16,hue,.38);
    if (ricochet) {
      const sideX=-Math.sin(angle),sideZ=Math.cos(angle);
      const bend=p.bounces===1?-1:1;
      const midX=x-vx*.025+.70*sideX*bend,midZ=z-vz*.025+.70*sideZ*bend;
      const farX=x-vx*.058-.50*sideX*bend,farZ=z-vz*.058-.50*sideZ*bend;
      this.segment(b.railShadow,farX,y-vy*.058,farZ,midX,y-vy*.025,midZ,.16,0x775026,.86);
      this.segment(b.railShadow,midX,y-vy*.025,midZ,x,y,z,.20,0xe7923c,.94);
      this.place(b.dark,x,y,z,.44,.38,.44,0xe7a04a,.95,.28,-angle,.30);
    } else if (isRail) {
      this.segment(b.railShadow,x-vx*.008,y-vy*.008,z-vz*.008,x+vx*.011,y+vy*.011,z+vz*.011,size*1.10,edge,1);
      this.segment(b.railShadow,x-vx*.005,y-vy*.005,z-vz*.005,x+vx*.009,y+vy*.009,z+vz*.009,size*.78,hue,.98);
      this.segment(b.rail,x,y,z,x+vx*.008,y+vy*.008,z+vz*.008,size*.21,WHITE,.46);
    } else if (p.weapon === 'void' || p.weapon === 'meteor') {
      this.place(b.dark,x,y,z,size,size,size,p.weapon==='void'?0x170a2c:0x502232,.93,spin*.4,spin,.3);
      this.place(b.glyph,x,y+.04,z,size*1.85,size*1.85,size*1.85,w.color,.9,.2,spin,.4);
    } else {
      const height = size * (p.weapon==='ice'?1.75:1);
      this.place(b.dark,x,y,z,size*1.09,height*1.09,size*1.09,edge,.97,spin*.5,spin,.2);
      this.place(b.dark,x,y,z,size*.82,height*.82,size*.82,hue,.98,spin*.5,spin,.2);
      this.place(core,x,y,z,size*.54,height*.54,size*.54,hue,.51,spin*.5,spin,.2);
      this.place(b.orb,x,y,z,size*.16,size*.16,size*.16,WHITE,.43);
    }
    if (p.weapon==='thunder') {
      this.lightning(x,y,z,x-vx*.04,y+.55,z-vz*.04,p.id,.78,w.color,.055);
    }
    if (p.weapon==='prism' || p.weapon==='drain' || p.weapon==='shockwave') {
      this.place(b.arc,x,y,z,size*2.4,size*1.5,size*1.25,w.color,.8,Math.PI*.34,-angle+Math.PI*.5,0);
    }
    if (p.weapon==='cluster' || p.weapon==='acid' || p.weapon==='vine') {
      for(let i=0;i<3;i++) {
        const a=spin+i*TWO_PI/3;
        this.place(p.weapon==='vine'?b.shard:b.orb,x+Math.cos(a)*size*1.35,y+Math.sin(a)*size,z+Math.sin(a)*size*1.4,size*.53,size*.75,size*.53,w.color,.73,a,spin,0);
      }
    }
    if (p.weapon==='ice') {
      for (let i=0;i<3;i++) {
        const fall=.02+i*.017, angle=spin+i*TWO_PI/3, offset=.27+i*.11;
        this.place(b.gem,x-vx*fall+Math.cos(angle)*offset,y-vy*fall+.22,z-vz*fall+Math.sin(angle)*offset,
          .14,.28,.14,w.color,.63-.11*i,.53,angle,.36);
      }
    }
    if (p.weapon==='time') {
      const ring=.86+size*.4;
      this.place(b.glyph,x,y+.075,z,ring,1,ring,w.color,.74,.6,-angle,.58);
      this.place(b.plank,x,y+.31,z,.11,.58,.12,w.color,.83,.72,angle,spin);
    }
    if (p.weapon==='fire'||p.weapon==='meteor') {
      this.place(b.mist,x-vx*.072,Math.max(.17,y-vy*.065),z-vz*.072,size*1.6,1,size*1.6,0x503039,.54,.7,spin,.22);
      this.place(b.orb,x-vx*.049,Math.max(.18,y-vy*.042),z-vz*.049,size*.7,size*.95,size*.7,0xff592b,.58);
    }
    if (p.gravity && p.owner===0 && p.weapon!=='meteor') {
      this.place(b.mist,x,.06,z,size*1.3,1,size*1.3,SOOT,.36);
    }
  }

  emission(e,t,color) {
    const firstPerson=this.firstPerson&&e.owner===0;
    const b=this.batches, angle=e.angle, dx=Math.cos(angle), dz=Math.sin(angle);
    const alpha=(1-t)**6*(firstPerson?.62:1);
    const flash=e.type==='shot' && e.weapon==='shell' ? 1.08 : 1.28;
    const spread = (.32+easeOut(t)*.9)*(firstPerson?.59:1);
    this.segment(b.rail,e.x-dx*.35,e.y,e.z-dz*.35,e.x+dx*(1.85-t*.4),e.y,e.z+dz*(1.85-t*.4),spread*.52,color,alpha*.65);
    this.segment(b.rail,e.x,e.y,e.z,e.x+dx*2.05*flash,e.y+.07,e.z+dz*2.05*flash,spread*.23,WHITE,alpha);
    this.place(b.gem,e.x,e.y,e.z,spread*.9,spread,spread*.9,WHITE,alpha,0,angle,t*.6);
    for (let i=0;i<4;i++) {
      const a=angle+(i-1.5)*.24;
      const extent=1.2+t*(5+i*.4);
      this.segment(b.rail,e.x+Math.cos(a)*(extent-.5),e.y+.2*i,e.z+Math.sin(a)*(extent-.5),
        e.x+Math.cos(a)*extent,e.y+(.25*i+t*.4),e.z+Math.sin(a)*extent,.072,color,alpha*.78);
    }
    const plume=e.weapon==='shell'||e.weapon==='fire'||e.weapon==='meteor';
    if(plume&&t>.04){
      for(let i=0;i<3;i++){
        const a=angle+(i-1)*.48;
        const d=(.55+i*.28)*easeOut(t)*2.1;
        const drift=.36+t*(.94+i*.35);
        this.place(b.mist,e.x+Math.cos(a)*d,e.y+t*(.62+i*.2),e.z+Math.sin(a)*d,
          drift,1,drift*.74,0x4c4543,(1-t)**1.5*(firstPerson?.18:.42),.72,a,.22);
      }
    }
    if(e.weapon==='shell'){
      const side=1.42+2.35*t;
      this.place(b.dark,e.x-dx*1.9-dz*side,Math.max(.14,e.y-.4+t*1.9-4.9*t*t),e.z-dz*1.9+dx*side,
        .16,.32,.16,0xd59545,(1-t)*.88,t*14,angle,t*9.3);
    }
  }

  debris(e,t,color,amount=13,force=1,whiteTips=true) {
    const b=this.batches;
    const count = this.reduced ? Math.ceil(amount*.45) : amount;
    for(let i=0;i<count;i++) {
      const n=e.seed*23.7+i*13.81;
      const a=noise(n)*TWO_PI;
      const speed=(.9+noise(n+9)*6.7)*force;
      const height=(1.3+noise(n+6)*5.1)*force;
      const r=(.12+t)*speed;
      const x=e.x+Math.cos(a)*r,y=Math.max(.11,e.y+Math.sin(Math.PI*t)*height-.95*t),z=e.z+Math.sin(a)*r;
      const size=(.13+noise(n+3)*.26)*(1-t*.55);
      this.place(i%3===0?b.shard:b.rail,x,y,z,size,size*(i%3===0?2.6:3.6),size,whiteTips&&i%4===0?WHITE:color,(1-t)*.95,t*7+i,a,t*9.3);
    }
  }

  clockFace(x,z,radius,phase,alpha) {
    const {band,glyph,rail,railShadow,gem}=this.batches;
    this.place(band,x,.091,z,radius,1,radius,0xc38b31,alpha*.48);
    this.place(glyph,x,.102,z,radius*.84,1,radius*.84,0xffd482,alpha*.55,0,.25,0);
    for(let i=0;i<12;i++) {
      const angle=i*TWO_PI/12, dx=Math.cos(angle),dz=Math.sin(angle);
      const inner=radius*(i%3===0?.63:.73),outer=radius*.82;
      this.segment(railShadow,x+dx*inner,.131,z+dz*inner,x+dx*outer,.131,z+dz*outer,
        i%3===0?.17:.105,0x795126,alpha*.83);
    }
    for(let i=0;i<2;i++) {
      const angle=i===0?phase:-phase*.31-Math.PI*.62;
      const depth=radius*(i===0?.58:.35),dx=Math.cos(angle),dz=Math.sin(angle);
      this.segment(railShadow,x,.15,z,x+dx*depth,.15,z+dz*depth,.18,0x684127,alpha*.87);
      this.segment(rail,x,.22,z,x+dx*depth,.22,z+dz*depth,.09,0xffc862,alpha*.65);
    }
    this.place(gem,x,.29,z,.29,.31,.29,0xffe6a4,alpha*.78);
  }

  impact(e, t, weapon) {
    const b=this.batches, {x,y,z}=e, color=weapon.color, r=weapon.radius;
    const flashRange=this.firstPerson?Math.hypot(x-this.viewer.x,z-this.viewer.z):Infinity;
    const cameraClearance=.44+.56*saturate(flashRange/14);
    const lightLimit=this.reduced?.69:1;
    const front=easeOut(t), flash=(1-saturate(t*7.5))*cameraClearance*lightLimit, fade=1-t;
    const size = Math.min(2.85,.8+r*.19)*(.62+.38*cameraClearance);
    if (flash > 0) {
      this.place(b.orb,x,y,z,size*(.65+t*4),size*.76,size*(.65+t*4),color,.69*flash);
      const core=size*(.38+cameraClearance*.17);
      this.place(b.gem,x,y+.17,z,core,core*1.16,core,WHITE,flash*.79,0,t*6,0);
      this.place(b.mist,x,.09,z,size*(1+front*1.2),1,size*(1+front*1.2),color,flash*.34);
    }
    this.place(b.mist,x,.055,z,r*.9,1,r*.9,SOOT,.34*fade);
    const signature=weapon.style==='ice'||weapon.style==='bolt'||weapon.style==='void'||weapon.style==='time'||weapon.style==='vine';
    this.debris(e,t,color,weapon.style==='meteor'?21:signature?5:9,(r>7?1.2:.85)*cameraClearance,
      weapon.style==='burst'||weapon.style==='meteor');
    switch (weapon.style) {
      case 'ice': {
        const crystalHold=saturate(t/.16)*(1-saturate((t-.52)/.48));
        const count=this.reduced?5:8;
        this.place(b.mist,x,.087,z,r*front,1,r*front,0x4099b5,fade*.53);
        for(let i=0;i<count;i++) {
          const a=i*TWO_PI/count,p=front*r*(.46+.12*noise(i+e.seed));
          const h=(1.5+noise(i+e.seed)*2.8)*crystalHold*cameraClearance;
          const px=x+Math.cos(a)*p,pz=z+Math.sin(a)*p;
          this.segment(b.railShadow,x,.105,z,px,.115,pz,.115,FROST_RIM,fade*.95);
          this.place(b.dark,px,h*.52,pz,.48,h,.43,FROST_RIM,fade*.69,.17,a,-.32);
          this.place(b.gem,px,h*.76,pz,.38,h*.75,.36,color,fade*.86,.19,a,-.38);
          this.place(b.gem,px-.38,h*.5,pz+.28,.23,h*.43,.24,0x54bada,fade*.62,-.35,a,.26);
        }
        break;
      }
      case 'bolt': {
        const strike=(1-saturate(t*2.8))*cameraClearance;
        this.lightning(x+.7,(9+fade*5)*cameraClearance,z-1.9,x,y,z,e.seed,strike,color,.24);
        this.place(b.gem,x,y+.2,z,.52+front,.32,.52+front,color,fade*.74,0,e.seed,0);
        for(let i=0;i<(this.reduced?2:3);i++) {
          const a=e.seed+i*TWO_PI/3, d=r*front*(.58+i*.13);
          this.lightning(x,y*.45,z,x+Math.cos(a)*d,.17,z+Math.sin(a)*d,e.seed+i*51,
            (1-saturate(t*1.8))*.72*cameraClearance,color,.105);
        }
        break;
      }
      case 'void': {
        const open=saturate(t/.17), sink=1-saturate((t-.48)/.52);
        this.place(b.mist,x,.071,z,r*.65*open,1,r*.65*open,0x211536,sink*.75);
        this.place(b.dark,x,y+.95*cameraClearance,z,size*(.81+t*.12),size*open*sink,size*(.81+t*.12),0x1b102b,sink*.98);
        for(let i=0;i<(this.reduced?4:7);i++) {
          const a=i*TWO_PI/7+(this.reduced?0:t*5.1), dd=r*(.14+.53*fade);
          const px=x+Math.cos(a)*dd,pz=z+Math.sin(a)*dd;
          this.place(b.arc,px,y*.4+.24,pz,2.35*sink,1.22*sink,.84,color,sink*.69,1.34,a,0);
          this.place(b.dark,px,y*.45+.5+Math.sin(a)*.31,pz,.28,.17,.34,0x4e2963,sink*.9,a,0,.45);
        }
        break;
      }
      case 'time': {
        this.clockFace(x,z,r*.88*front,this.reduced?.22:-t*TWO_PI,fade*.88);
        for(let i=0;i<4;i++) {
          const a=i*TWO_PI/4+.785,p=r*.54*front,height=2.36*envelope(t,.12)*cameraClearance;
          const px=x+Math.cos(a)*p,pz=z+Math.sin(a)*p;
          this.segment(b.railShadow,px,.21,pz,px,height+.21,pz,.16,0x9c7029,fade*.82);
          this.place(b.gem,px,height+.22,pz,.27,.47,.27,color,fade*.68,0,a,0);
        }
        break;
      }
      case 'vine': {
        const branches=this.reduced?4:6;
        const foliage=1-saturate((t-.58)/.42);
        for(let i=0;i<branches;i++) {
          const a=i*TWO_PI/branches+.21, p=r*.76*front;
          let px=x,py=.14,pz=z;
          for(let j=1;j<=4;j++){
            const u=j/4,a2=a+Math.sin(u*4.4+i)*.23;
            const nx=x+Math.cos(a2)*p*u, ny=.14+Math.sin(u*2.42)*1.92*front*cameraClearance,nz=z+Math.sin(a2)*p*u;
            this.segment(b.railShadow,px,py,pz,nx,ny,nz,.31*(1-u*.61),LEAF_RIM,foliage*.97);
            this.segment(b.rail,px,py+.1,pz,nx,ny+.1,nz,.10*(1-u*.5),0x56b767,foliage*.64);
            if(j%2===0) {
              const side=(i%2===0?1:-1);
              this.place(b.shard,nx+side*.45,ny+.18,nz,.38,.72,.38,color,foliage*.81,.3,a2,side*.65);
              this.place(b.dark,nx+side*.40,ny+.07,nz,.34,.38,.37,0x397e4f,foliage*.87,.62,a2,side*.55);
            }
            px=nx;py=ny;pz=nz;
          }
        }
        break;
      }
      case 'fire': {
        const spread=saturate(t/.28), heat=envelope(t,.12);
        this.place(b.mist,x,.067,z,r*spread,1,r*.83*spread,WARM_CINDER,fade*.67);
        for(let i=0;i<(this.reduced?5:8);i++) {
          const a=i*TWO_PI/8+e.angle*.25,d=r*(.3+.42*noise(i+e.seed))*spread;
          const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
          const h=(1.2+noise(i+44)*2.1)*heat*cameraClearance;
          this.place(b.dark,px,h*.52,pz,.65,h*.81,.58,0xc74623,fade*.90,.36,a,-.31);
          this.place(b.arc,px,h*.63,pz,.72+heat,1.11*h,.64,0xff6428,fade*.48,.15,a,-.36);
          this.place(b.shard,px,h*.88,pz,.36,h*.56,.41,0xffac52,heat*.60,.1,a,.27);
          if(i%2===0)this.place(b.mist,px+.65,h+.25+t*1.6,pz-.45,1.28+t,1,1.13+t,SOOT,fade*.56,.77,a,.24);
        }
        break;
      }
      case 'acid':
        for(let i=0;i<6;i++) {
          const a=i*TWO_PI/6, d=r*.73*front*(.82+noise(i+e.seed)*.18);
          const h=(.5+noise(i*3+e.seed))*1.6*envelope(t,.12)*cameraClearance;
          const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
          this.place(b.dark,px,.55*h,pz,.67+t,h+.12,.67+t,0x568827,fade*.76);
          this.place(b.orb,px,h*.83,pz,.47+t*.62,h+.08,.47+t*.62,color,fade*.54,.21,a,0);
        }
        break;
      case 'plasma': {
        const dx=Math.cos(e.angle), dz=Math.sin(e.angle), pitch=1+front*6.1;
        this.segment(b.railShadow,x-dx*3,y,z-dz*3,x+dx*pitch,y+.22,z+dz*pitch,.42*fade,0x21474b,fade*.95);
        this.segment(b.rail,x-dx*2.5,y+.15,z-dz*2.5,x+dx*pitch*.91,y+.29,z+dz*pitch*.91,.22*fade,color,fade*.7);
        for(let i=0;i<3;i++) {
          const d=front*(1+i*.45);
          this.place(b.arc,x+dx*d,y+.06,z+dz*d,1.48+front,1.2+front,1,color,fade*.62,.12,-e.angle+1.4,0);
        }
        break;
      }
      case 'ricochet':
        for(let i=-2;i<=2;i++) {
          const a=e.angle+i*.34+.78, d=1+front*(2.6+(2-Math.abs(i))*.9);
          this.segment(b.railShadow,x,y,z,x+Math.cos(a)*d,y+.22+i*.16,z+Math.sin(a)*d,.17,0x754220,fade*.83);
          this.segment(b.rail,x,y+.12,z,x+Math.cos(a)*d*.91,y+.31+i*.16,z+Math.sin(a)*d*.91,.10,color,fade*.64);
        }
        break;
      case 'cluster':
        for(let i=0;i<5;i++) {
          const a=i*TWO_PI/5,d=r*front;
          this.place(b.gem,x+Math.cos(a)*d,y+.5+Math.sin(Math.PI*t)*1.3,z+Math.sin(a)*d,fade*.72,fade*.9,fade*.72,i%2?color:GOLD,fade,a,t*4,0);
        }
        break;
      case 'meteor':
        this.segment(b.rail,x+1.6*fade,10*fade+.4,z-2*fade,x,y,z,2.4*flash+.5,0xff702c,fade*.64);
        for(let i=0;i<7;i++){
          const a=i*TWO_PI/7,p=r*front*.63;
          this.place(b.dark,x+Math.cos(a)*p,.32+Math.sin(Math.PI*t)*2,z+Math.sin(a)*p,.39+fade*.46,.6+fade*.4,.5,0x4c3438,fade,a,t*3,0);
        }
        this.place(b.band,x,.105,z,r*front,1,r*front,GOLD,fade*.82);
        break;
      case 'wave':
        for(let i=0;i<3;i++){
          const dist=(1+front*6.2)*(1-i*.2);
          this.place(b.arc,x+Math.cos(e.angle)*dist,.31+i*.34,z+Math.sin(e.angle)*dist,2.2+front*3.1,1.1+front,1.1,color,fade*(.66-i*.1),1.36,-e.angle+Math.PI*.5,0);
        }
        break;
      case 'drain': {
        const reach=Math.hypot(e.ex-x,e.ez-z);
        if(reach>1){
          const pulse=easeOut(t),brightness=(1-t)**.7;
          const sideX=(z-e.ez)/reach,sideZ=(e.ex-x)/reach;
          for(let i=0;i<(this.reduced?2:4);i++){
            const along=saturate((pulse-i*.10)*1.6);
            const lift=Math.sin(along*Math.PI)*2.2;
            const back=Math.max(0,along-.085);
            const bend=Math.sin(along*TWO_PI)*2.4,priorBend=Math.sin(back*TWO_PI)*2.4;
            const px=mix(x,e.ex,along)+sideX*bend,py=mix(y,e.ey,along)+lift,pz=mix(z,e.ez,along)+sideZ*bend;
            this.segment(b.railShadow,mix(x,e.ex,back)+sideX*priorBend,mix(y,e.ey,back)+Math.sin(back*Math.PI)*2.2,
              mix(z,e.ez,back)+sideZ*priorBend,px,py,pz,.30,0x842e54,brightness*.93);
            this.place(b.gem,px,py,pz,.31,.47,.31,color,brightness,0,t*4+i,0);
          }
        }
        for(let i=0;i<6;i++){
          const a=i*TWO_PI/6+t*3,d=2.3*fade+.1;
          this.segment(b.rail,x+Math.cos(a)*d,y+front*2.7,z+Math.sin(a)*d,x,y+.25,z,.12,color,fade*.8);
        }
        this.place(b.gem,x,y+front*3,z,.64,.83,.64,color,fade,0,t*5,0);
        break;
      }
      case 'prism': {
        for(let i=0;i<3;i++){
          const a=e.angle+(i-1)*.74-.3,d=1+front*4.5;
          this.segment(b.rail,x,y,z,x+Math.cos(a)*d,y+i*.29,z+Math.sin(a)*d,.26,PRISM_COLORS[i],fade*.84);
          this.place(b.gem,x+Math.cos(a)*d,y+.7,z+Math.sin(a)*d,.45,.64,.45,PRISM_COLORS[i],fade,0,t*5,0);
        }
        break;
      }
      default:
        this.place(b.band,x,.095,z,1+r*front,1,1+r*front,color,fade*.82);
        this.place(b.mist,x+front*.8,.3+front*.26,z-front*.65,2.3*front,1,2.1*front,0x855246,fade*.54,.3,0,-.45);
    }
  }

  field(f, now) {
    const b=this.batches, {x,z,radius:r}=f, w=WEAPONS[f.weapon], a=saturate((f.until-now)*2.3);
    const close=this.firstPerson&&Math.hypot(x-this.viewer.x,z-this.viewer.z)<12;
    const clearance=close?.53:1;
    this.place(b.floor,x,.061,z,r,1,r,f.weapon==='void'?0x391e5c:w.color,a*.15);
    this.place(f.weapon==='time'?b.glyph:b.band,x,.08,z,r,1,r,w.color,a*.51,0,0,0);
    if(f.weapon==='void') {
      this.place(b.dark,x,1.16*clearance,z,1.42,1.33*clearance,1.42,0x170e2e,a*.9,0,this.time,0);
      const count=this.reduced?5:8;
      for(let i=0;i<count;i++){
        const cycle=(this.time*.82+i/count)%1,phase=(this.reduced?0:this.time*1.28)+i*TWO_PI/count;
        const d=(.16+(1-cycle)**1.4*.64)*r;
        const px=x+Math.cos(phase)*d,pz=z+Math.sin(phase)*d;
        this.place(b.gem,px,.36+cycle*.57*clearance,pz,.31,.17,.41,w.color,a*.73,0,phase,0);
        if(i%2===0)this.place(b.arc,px,.21,pz,1.72,1.10*clearance,1.2,w.color,a*.61,1.3,phase,0);
      }
    } else if(f.weapon==='time') {
      this.clockFace(x,z,r*.89,this.reduced?.22:-now*.7,a*.82);
    } else {
      const fire=f.weapon==='fire';
      const count=this.reduced?6:10;
      for(let i=0;i<count;i++){
        const angle=noise(i+f.id)*TWO_PI, d=r*(.14+noise(i*3+f.id)*.68);
        const px=x+Math.cos(angle)*d,pz=z+Math.sin(angle)*d, phase=(this.time*(fire?1.8:1.2)+noise(f.id+i*4))%1;
        const size=.32+Math.sin(Math.PI*phase)*.63;
        this.place(fire?b.dark:b.orb,px,.17+phase*(fire?1.7:1.0)*clearance,pz,size,size*(fire?1.7:.67)*clearance,size,
          fire?(i%3===0?0xde782e:0xab3821):w.color,a*(1-phase)*.76,phase*.37,angle,.41);
        if(fire&&i%3===0)this.place(b.mist,px+phase*.8,.5+phase*2.5*clearance,pz,size*2.1,1,size*1.8,0x41303d,a*(1-phase)*.48,.95,angle,0);
      }
    }
  }

  status(tank, now) {
    const b=this.batches, {x,z}=tank;
    if(!tank.alive)return;
    if(tank.shield>0) {
      const charge=saturate(tank.shield/50), pulse=.76+.24*Math.sin(this.time*4);
      this.place(b.glyph,x,.09,z,3.66,1,3.66,0x7ae8ff,charge*.74,0,this.time*.4,0);
      const hit=tank.hit>now?1:0;
      this.place(b.orb,x,1.15,z,3.55,2.45,3.55,0x6bd8ff,(.11+hit*.12)*charge*pulse);
      for(let i=0;i<4;i++){
        const a=this.time*.94+i*Math.PI*.5;
        this.place(b.arc,x+Math.cos(a)*2.84,1.13,z+Math.sin(a)*2.84,1.22,1.35,1,0xa5f4ff,charge*.63,0,-a+Math.PI*.5,.46);
      }
    }
    if(tank.root>now||tank.slow>now) {
      const rooted=tank.root>now, color=rooted?0x9fff95:0x9ceeff;
      const fade=saturate((rooted?tank.root:tank.slow)-now);
      for(let i=0;i<5;i++){
        const a=i*TWO_PI/5;
        this.place(rooted?b.shard:b.gem,x+Math.cos(a)*2.4,.55,z+Math.sin(a)*2.4,.43,1.24,.48,color,fade*.72,.32,a,-.43);
      }
    }
  }

  pickup(e, t, weapon) {
    const {x,z}=e,b=this.batches;
    const rise=easeOut(t);
    const close=this.firstPerson&&Math.hypot(x-this.viewer.x,z-this.viewer.z)<9;
    const height=close?.58:1,alpha=(1-t)*(close?.69:1);
    const color=PICKUPS[e.kind]?.color ?? weapon.color;
    const base=.75+rise*1.6*height;
    this.place(b.mist,x,.072,z,1.5+rise*2.2,1,1.5+rise*2.2,color,alpha*.26);
    switch(e.kind){
      case 'coin':
        for(let i=0;i<(this.reduced?4:7);i++){
          const a=i*TWO_PI/7+.35,spread=.24+rise*2.3, lift=base+Math.sin(t*Math.PI)*(.48+i*.13)*height;
          const px=x+Math.cos(a)*spread,pz=z+Math.sin(a)*spread;
          const yaw=a+(this.reduced?0:t*5.1);
          this.place(b.dark,px,lift,pz,.35,.095,.35,0x9c622b,alpha*.98,.75,yaw,.3);
          this.place(b.glyph,px,lift+.094,pz,.28,.5,.28,0xffd47b,alpha*.78,.75,yaw,.3);
        }
        break;
      case 'repair':
        for(let i=0;i<3;i++){
          const direction=(i-1)*1.45;
          const scale=i===1?1:.54;
          const y=base+(1-Math.abs(i-1))*.95*height;
          const px=x+direction*rise;
          this.place(b.plank,px,y,z,.17,1.43*scale,.43*scale,color,alpha*.82,0,.42,0);
          this.place(b.plank,px,y,z,.17,.43*scale,1.43*scale,color,alpha*.82,0,.42,0);
          this.segment(b.railShadow,px,.12,z,px,y*.7,z,.08,0x367f50,alpha*.49);
        }
        break;
      case 'shield':
        this.place(b.glyph,x,.11,z,1+rise*2.85,1,1+rise*2.85,color,alpha*.61,0,.31,0);
        for(let i=0;i<5;i++){
          const a=i*TWO_PI/5, d=.33+rise*2.7;
          const px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
          this.place(b.arc,px,.45+rise*.52*height,pz,1.0,1.56*height,1,color,alpha*.67,0,-a+Math.PI*.5,.48);
          this.place(b.gem,px,base*.7,pz,.24,.57*height,.23,0xc9fbff,alpha*.72,0,a,.32);
        }
        break;
      case 'armor':
        for(let i=0;i<4;i++){
          // Heavy plate pairs settle toward the hull, unlike outward repair or coin effects.
          const angle=e.heading+Math.PI*.5+i*TWO_PI/4;
          const spread=1.42+1.32*(1-rise);
          const px=x+Math.cos(angle)*spread,pz=z+Math.sin(angle)*spread;
          const y=.94+Math.sin(t*Math.PI)*.89*height;
          this.place(b.dark,px,y,pz,.77,.55*height,.28,0x674a35,alpha*.93,.18,-angle,.22);
          this.place(b.plank,px,y+.13,pz,.55,.55*height,.12,color,alpha*.73,.16,-angle,.20);
        }
        break;
      case 'speed': {
        const dx=Math.cos(e.heading),dz=Math.sin(e.heading), sx=-dz,sz=dx;
        for(let i=0;i<3;i++){
          const d=1.23+rise*2.65-i*.86, width=1.43-.19*i;
          const ax=x+dx*d,az=z+dz*d,ox=x+dx*(d-1.45),oz=z+dz*(d-1.45);
          for(let s=-1;s<=1;s+=2){
            const y=.33+i*.17*height;
            this.segment(b.railShadow,ox+sx*s*width,y,oz+sz*s*width,ax,y,az,.18,0x296e63,alpha*.88);
            this.segment(b.rail,ox+sx*s*width*.8,y+.05,oz+sz*s*width*.8,ax,y+.05,az,.10,color,alpha*.76);
          }
        }
        break;
      }
      case 'power':
        for(let i=0;i<4;i++){
          const a=i*TWO_PI/4+e.heading,d=1.25+rise*1.58,px=x+Math.cos(a)*d,pz=z+Math.sin(a)*d;
          const y=.57+rise*2.35*height;
          this.segment(b.railShadow,px,.27,pz,px,y,pz,.14,0x883745,alpha*.78);
          this.place(b.shard,px,y+.1,pz,.29,.79*height,.33,color,alpha*.83,0,a,.18);
          this.segment(b.rail,px,y,pz,x,base+.7*height,z,.081,color,alpha*.57);
        }
        this.place(b.gem,x,base+.74*height,z,.46,.55*height,.46,0xffa080,alpha*.73,0,t*2.1,0);
        break;
      case 'ammo':
        for(let i=0;i<3;i++){
          const a=e.heading+.49, d=(i-1)*(.61+rise);
          const px=x-Math.sin(a)*d,pz=z+Math.cos(a)*d;
          const y=base+i*.24*height,len=.68+rise*.59;
          this.segment(b.railShadow,px,y,pz,px+Math.cos(a)*len,y+.57*height,pz+Math.sin(a)*len,.29,0x3b3b44,alpha*.97);
          this.segment(b.rail,px+Math.cos(a)*len*.66,y+.38*height,pz+Math.sin(a)*len*.66,
            px+Math.cos(a)*len,y+.57*height,pz+Math.sin(a)*len,.17,color,alpha*.82);
        }
        break;
    }
  }

  effect(e) {
    const {x,y,z}=e,b=this.batches;
    const t=saturate(e.age/e.duration), alpha=1-t;
    const weapon=WEAPONS[e.weapon]??WEAPONS.shell;
    switch(e.type) {
      case 'shot': this.emission(e,t,weapon.color);break;
      case 'impact': this.impact(e,t,weapon);break;
      case 'arc': this.lightning(x,y,z,e.ex,e.ey,e.ez,e.seed,alpha,weapon.color);break;
      case 'warning':{
        const radius=e.weapon==='thunder'?11:weapon.radius;
        const pulse=.66+(this.reduced?.14:.32)*Math.sin(this.time*(9+t*12));
        const color=e.weapon==='thunder'?0xb89bff:e.weapon==='fire'?0xffb36d:0xff794f;
        this.place(b.floor,x,.075,z,radius,1,radius,color,.1+pulse*.13);
        this.place(b.band,x,.1,z,radius,1,radius,color,.8);
        this.place(b.glyph,x,.105,z,radius*(.31+.66*t),1,radius*(.31+.66*t),WHITE,.43*pulse,0,this.time*.1,0);
        for(let i=0;i<6;i++){
          const angle=i*TWO_PI/6;
          const a=radius*.84,beta=radius*1.06;
          this.segment(b.rail,x+Math.cos(angle)*a,.115,z+Math.sin(angle)*a,x+Math.cos(angle)*beta,.115,z+Math.sin(angle)*beta,.12,color,.8);
        }
        break;
      }
      case 'destroy':
        if(t<.29)this.impact(e,t/.29,WEAPONS.meteor);
        for(let i=0;i<6;i++){
          const f=i/5, rise=t*(1.2+f*5.6), drift=f*3.3;
          this.place(b.mist,x+drift*t,Math.max(.35,y*.45+rise),z-drift*.44,1.5+t*(2+f),1,1.6+t*(2+f),i%3===0?0x60434b:SOOT,alpha*.48,1.17,f,0);
        }
        this.place(b.mist,x,.067,z,3.6,1,3.6,SOOT,alpha*.88);
        break;
      case 'hit':{
        if(e.absorbed>0){
          const scale=3.25+easeOut(t)*1.55;
          this.place(b.arc,x,y+.65,z,2.1+easeOut(t)*1.4,1.76,1,0x8eefff,alpha*.78,1.1,.65,t*.38);
          this.place(b.glyph,x,.115,z,scale,1,scale,0x8eefff,alpha*.72);
        }
        this.debris(e,t,e.absorbed>0?0x8eefff:weapon.color,3,.43,false);
        break;
      }
      case 'pickup': this.pickup(e,t,weapon);break;
      case 'spawn':{
        const press=1-easeOut(t);
        const spread=2.35+easeOut(t)*4.1;
        for(let i=0;i<8;i++){
          const a=i*TWO_PI/8+e.seed;
          const dx=Math.cos(a),dz=Math.sin(a);
          this.place(b.mist,x+dx*spread,.15+t*.65,z+dz*spread,2.1+t,1,1.9+t,0x8b7265,alpha*.47,.44,a,.12);
          if(i%2===0)this.segment(b.rail,x+dx*2.2,.33+press*3,z+dz*2.2,x+dx*2.2,.36,z+dz*2.2,.10,0xffa860,alpha*.69);
        }
        break;
      }
    }
  }

  layTracks(dt,tank){
    if(dt>0&&tank.alive&&this.time>=this.nextTrack&&Math.hypot(tank.vx,tank.vz)>5){
      const track=this.tracks[this.trackCursor];
      track.x=tank.x-Math.cos(tank.heading)*1.36;
      track.z=tank.z-Math.sin(tank.heading)*1.36;
      track.heading=tank.heading;
      track.expires=this.time+3.65;
      this.nextTrack=this.time+.095;
      this.trackCursor=(this.trackCursor+1)%this.tracks.length;
    }
    for(const track of this.tracks){
      const age=3.65-(track.expires-this.time);
      if(age>=3.65)continue;
      const crossX=-Math.sin(track.heading),crossZ=Math.cos(track.heading);
      const fade=(1-age/3.65)**1.5;
      for(let side=-1;side<=1;side+=2){
        const x=track.x+crossX*1.55*side,z=track.z+crossZ*1.55*side;
        this.place(this.batches.mist,x,.062,z,1.48,1,.50,0x3c332a,fade*.33,0,-track.heading,0);
        if(!this.reduced&&age<.34){
          this.place(this.batches.mist,x+crossX*age,.19+age,z+crossZ*age,
            .83+age,1,.68+age,0xc4b08a,(1-age/.34)*.16,.8,-track.heading,.24);
        }
      }
    }
  }

  update(dt, world, firstPerson=false) {
    this.firstPerson=Boolean(firstPerson&&world?.player);
    this.viewer=world?.player;
    this.time += Math.max(0, Math.min(dt, .1));
    for(const b of this.batchList)b.next=0;
    if(world) {
      this.layTracks(dt,world.player);
      for(const s of world.projectiles)this.projectile(s,!world.isHostile(world.player,s.owner));
      for(const f of world.fields)this.field(f,world.time);
      for(const t of world.tanks)this.status(t,world.time);
    }
    for(const e of this.effects) {
      if(!e.type)continue;
      e.age+=dt;
      if(e.age>=e.duration)e.type=null;
      else this.effect(e);
    }
    for(const b of this.batchList) {
      b.mesh.count=b.next;
      if(!b.next)continue;
      b.mesh.instanceMatrix.needsUpdate=true;
      b.mesh.instanceColor.needsUpdate=true;
      b.alpha.needsUpdate=true;
    }
  }
}
