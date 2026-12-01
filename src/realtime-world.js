import {ARENAS, LEVELS, PALM_GROVES, WEAPONS, ITEMS, MAX_UPGRADE, upgradeCost} from './realtime-data.js';

export const STEP = 1 / 60;
const STORAGE = 'wild-tides-operations-v1';
const range = (v,a,b) => Math.max(a,Math.min(b,v));
const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const distanceSquared = (x,z,a) => (x-a.x)**2+(z-a.z)**2;
const weaponIds = Object.keys(WEAPONS).slice(1);
export const PICKUP_VALUES = Object.freeze({
  coin:16,repair:30,shield:42,maxShield:100,armor:.09,speed:.15,power:.18,ammo:4,maxStacks:3,
});
export const PICKUPS = {
  coin:{name:'戰地現金',color:0xffd276,icon:'◈'},repair:{name:'緊急維修',color:0x87ef9e,icon:'✚'},
  shield:{name:'能量護盾',color:0x72e4ff,icon:'⬟'},armor:{name:'附加裝甲',color:0xffbf77,icon:'▰'},
  speed:{name:'引擎增壓',color:0x6df3cb,icon:'»'},power:{name:'火控強化',color:0xf98289,icon:'ϟ'},
};

export function newProfile() {
  return {coins:100,upgrades:{power:0,armor:0,health:0,speed:0},stock:{medkit:1,fire:4,ice:4,thunder:3},clears:{}};
}
export function loadProfile(storage) {
  const fresh=newProfile();
  try {
    const saved=JSON.parse(storage.getItem(STORAGE));
    if(!saved) return fresh;
    const nonnegative = n => Number.isFinite(n) ? Math.max(0,Math.floor(n)) : 0;
    return {coins:nonnegative(saved.coins),upgrades:Object.fromEntries(Object.keys(fresh.upgrades).map(k=>[k,range(nonnegative(saved.upgrades?.[k]),0,MAX_UPGRADE)])),
      stock:Object.fromEntries(Object.keys(ITEMS).map(k=>[k,nonnegative(saved.stock?.[k])])),
      clears:Object.fromEntries(Object.keys(LEVELS).map(k=>[k,nonnegative(saved.clears?.[k])]))};
  } catch {return fresh;}
}
export function saveProfile(storage,profile) {
  try {storage.setItem(STORAGE,JSON.stringify(profile));} catch {}
}
export function buyUpgrade(profile,id) {
  if(!Object.hasOwn(profile.upgrades,id)) return false;
  const level=profile.upgrades[id],cost=upgradeCost(level);
  if(level>=MAX_UPGRADE||profile.coins<cost) return false;
  profile.coins-=cost;
  profile.upgrades[id]++;
  return true;
}
export function buyItem(profile,id) {
  if(!Object.hasOwn(ITEMS,id)||profile.coins<ITEMS[id].price) return false;
  profile.coins-=ITEMS[id].price;
  profile.stock[id]=(profile.stock[id]??0)+ITEMS[id].qty;
  return true;
}

function makeTank(id,x,z,hp) {
  return {id,x,z,y:0,vx:0,vz:0,yaw:0,heading:0,elev:0,hp,maxHP:hp,alive:true,shield:0,armor:0,cooldown:0,slow:0,root:0,hit:0,boost:0};
}

export class CombatWorld {
  constructor(levelId='easy',enemyCount,profile=newProfile(),seed=1,rules='solo') {
    this.levelId=Object.hasOwn(LEVELS,levelId)?levelId:'easy';
    this.level=LEVELS[this.levelId];
    this.arena=ARENAS[this.levelId];
    this.obstacles=[...this.arena.cover,...PALM_GROVES[this.levelId].map(([x,z])=>[x,z,.55])];
    this.patrol=this.levelId==='patrol';
    this.rules=['solo','teams','free-for-all'].includes(rules)?rules:'solo';
    this.enemyCount=this.levelId==='custom'?range(Math.floor(Number(enemyCount)||this.level.enemies),1,18):this.level.enemies;
    this.profile=profile;
    this.seed=seed>>>0;
    this.time=0;
    this.events=[];
    this.projectiles=[];
    this.pickups=[];
    this.fields=[];
    this.coins=0;
    this.kills=0;
    this.shots=0;
    this.result=null;
    this.settled=false;
    this.serial=0;
    this.nextPickup=4.5;
    this.pulse=0;
    this.nextPulse=5;
    this.nextSpawn=6;
    this.reinforcements=0;
    const ups=profile.upgrades;
    this.player=makeTank(0,...this.arena.start,116+ups.health*16);
    Object.assign(this.player,{team:0,weapon:'shell',ammo:{shell:Infinity},looted:{},mods:{armor:0,speed:0,power:0},armor:ups.armor*.05});
    this.syncAmmo();
    this.enemies=this.makeEnemies();
    this.allies=this.rules==='teams'?this.makeAllies():[];
    this.tanks=[this.player,...this.enemies,...this.allies];
    for(const kind of ['coin','repair','shield','armor','speed','power',...Array(6).fill('ammo')]) {
      this.spawnPickup(kind,this.findPickupPosition(this.pickups.length<4));
    }
  }
  rand() {
    this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0;
    return this.seed/4294967296;
  }
  blocked(x,z,r=0) {
    if(Math.hypot(x,z)>this.level.size-r) return true;
    return this.obstacles.some(([cx,cz,radius])=>(x-cx)**2+(z-cz)**2<(radius+r)**2);
  }
  ground(){return 0;}
  makeEnemies() {
    const tanks=[];
    for(let i=0;i<this.enemyCount;i++) {
      let x=0,z=0;
      for(let tries=0;tries<140;tries++) {
        const angle=this.rand()*Math.PI*2,r=18+this.rand()*(this.level.size-21);
        x=Math.cos(angle)*r;z=Math.sin(angle)*r;
        if(!this.blocked(x,z,2.7)&&distance({x,z},this.player)>24&&tanks.every(t=>distance(t,{x,z})>7)) break;
      }
      const tank=makeTank(i+1,x,z,this.level.health+(i%3===2?12:0));
      tank.cooldown=this.levelId==='hard'?2.7+i*.59:1.6+i*.24;
      tank.role=i%3;
      tank.team=this.rules==='free-for-all'?tank.id:1;
      if(this.patrol&&i>=2)tank.alive=false;
      tank.yaw=tank.heading=Math.atan2(this.player.z-z,this.player.x-x);
      tanks.push(tank);
    }
    return tanks;
  }
  makeAllies(){
    const allies=[];
    const forward=Math.atan2(-this.player.z,-this.player.x);
    const flanks=[0,1,2,3,4].map(i=>forward+(i%2?-1:1)*(1.38+Math.floor(i/2)*.42));
    for(let i=0;i<Math.min(5,Math.max(1,Math.ceil(this.enemyCount/2)));i++){
      let site=null;
      for(const radius of [13,18,9]){
        for(const turn of [0,.26,-.26,.48,-.48]){
          const angle=flanks[i]+turn;
          const point={x:this.player.x+Math.cos(angle)*radius,z:this.player.z+Math.sin(angle)*radius};
          if(this.blocked(point.x,point.z,2.7)||allies.some(tank=>distance(point,tank)<6))continue;
          site=point;
          break;
        }
        if(site)break;
      }
      if(!site)break;
      const tank=makeTank(this.enemyCount+i+1,site.x,site.z,this.level.health+12);
      Object.assign(tank,{team:0,role:i%3,cooldown:1.7+i*.25,yaw:forward,heading:forward});
      allies.push(tank);
    }
    return allies;
  }
  isHostile(tank,owner){
    if(tank.id===owner)return false;
    return tank.team!==this.tanks[owner]?.team;
  }
  respawnPatrol(){
    this.nextSpawn=this.time+3+this.rand()*4;
    const slot=this.enemies.find(tank=>!tank.alive);
    if(!slot)return;
    for(let i=0;i<36;i++){
      const angle=this.rand()*Math.PI*2,r=32+this.rand()*26;
      const x=this.player.x+Math.cos(angle)*r,z=this.player.z+Math.sin(angle)*r;
      if(this.blocked(x,z,3)||this.tanks.some(tank=>tank.alive&&distance(tank,{x,z})<8)) continue;
      const team=slot.team,role=slot.role;
      const heading=Math.atan2(this.player.z-z,this.player.x-x);
      Object.assign(slot,makeTank(slot.id,x,z,this.level.health),{team,role,heading,yaw:heading,targetId:null,cooldown:2});
      this.reinforcements++;
      this.events.push({type:'spawn',x,y:1,z});
      return;
    }
  }
  findPickupPosition(near=false) {
    for(let i=0;i<80;i++) {
      const a=this.rand()*Math.PI*2,r=near?5+this.rand()*16:8+this.rand()*(this.level.size-12);
      const x=Math.cos(a)*r+(near?this.player.x:0),z=Math.sin(a)*r+(near?this.player.z:0);
      if(!this.blocked(x,z,2.4)&&this.pickups.every(p=>distance(p,{x,z})>5)) return {x,z};
    }
    return {x:0,z:this.level.size-5};
  }
  spawnPickup(kind,pos,weapon) {
    const isAmmo=kind==='ammo';
    this.pickups.push({id:++this.serial,kind,weapon:isAmmo?(weapon??weaponIds[Math.floor(this.rand()*weaponIds.length)]):null,...pos});
  }
  syncAmmo() {
    for(const id of weaponIds) this.player.ammo[id]=(this.profile.stock[id]??0)+(this.player.looted[id]??0);
  }
  selectWeapon(id) {
    if(this.player.ammo[id]>0&&!this.result) this.player.weapon=id;
  }
  heal() {
    const p=this.player;
    if(this.result||p.hp>=p.maxHP||!(this.profile.stock.medkit>0)) return false;
    this.profile.stock.medkit--;
    p.hp=Math.min(p.maxHP,p.hp+45);
    this.events.push({type:'pickup',kind:'repair',x:p.x,z:p.z,text:'急救包 +45'});
    return true;
  }
  collect() {
    const p=this.player;
    for(let i=this.pickups.length-1;i>=0;i--) {
      const item=this.pickups[i];
      if(distance(p,item)>3.5) continue;
      this.pickups.splice(i,1);
      let text=PICKUPS[item.kind]?.name;
      if(item.kind==='coin') {
        this.coins+=PICKUP_VALUES.coin;
        text=`+${PICKUP_VALUES.coin} 戰地現金`;
      }
      if(item.kind==='repair') p.hp=Math.min(p.maxHP,p.hp+PICKUP_VALUES.repair);
      if(item.kind==='shield') p.shield=Math.min(PICKUP_VALUES.maxShield,p.shield+PICKUP_VALUES.shield);
      if(Object.hasOwn(p.mods,item.kind)) p.mods[item.kind]=Math.min(PICKUP_VALUES.maxStacks,p.mods[item.kind]+1);
      if(item.kind==='ammo') {
        p.looted[item.weapon]=(p.looted[item.weapon]??0)+PICKUP_VALUES.ammo;
        this.syncAmmo();p.weapon=item.weapon;text=`${WEAPONS[item.weapon].name} +${PICKUP_VALUES.ammo}`;
      }
      this.events.push({type:'pickup',...item,text});
    }
  }
  move(t,dx,dz,speed) {
    const len=Math.max(1,Math.hypot(dx,dz));
    const slowed=t.slow>this.time?.4:1;
    if(t.root>this.time) speed=0;
    const blend=1-Math.exp(-STEP*11);
    t.vx+=(dx/len*speed*slowed-t.vx)*blend;
    t.vz+=(dz/len*speed*slowed-t.vz)*blend;
    const x=t.x+t.vx*STEP,z=t.z+t.vz*STEP;
    const overlaps=(a,b)=>this.tanks.some(other=>other!==t&&other.alive&&distanceSquared(a,b,other)<13);
    if(!this.blocked(x,t.z,2.35)&&!overlaps(x,t.z)) t.x=x;else t.vx=0;
    if(!this.blocked(t.x,z,2.35)&&!overlaps(t.x,z)) t.z=z;else t.vz=0;
    if(Math.hypot(t.vx,t.vz)>1.2) {
      const target=Math.atan2(t.vz,t.vx),diff=Math.atan2(Math.sin(target-t.heading),Math.cos(target-t.heading));
      t.heading+=diff*blend;
    }
  }
  lob(t,id,aim) {
    const weapon=WEAPONS[id],start=3.25;
    const rangeToTarget=range(aim?Math.hypot(aim.x-t.x,aim.z-t.z):34,11,77);
    const life=range((rangeToTarget-start)/weapon.speed,.36,id==='meteor'?1.65:1.28);
    const gravity=id==='meteor'?105:47;
    return {life,gravity,vy:(.5*gravity*life**2-2.05)/life};
  }
  fire(t,id,angle,aim) {
    const w=WEAPONS[id],human=t.id===0;
    if(t.cooldown>0||this.result||(human&&!(t.ammo[id]>0))) return false;
    t.cooldown=w.cooldown*(human?1:this.level.rate/.57)*(.85+this.rand()*.3);
    if(human) {
      this.shots++;
      if(id!=='shell') {
        if(t.looted[id]>0) t.looted[id]--;
        else this.profile.stock[id]--;
        this.syncAmmo();
      }
    }
    const l=w.trajectory==='直射'?null:this.lob(t,id,aim);
    const size=3.25,x=t.x+Math.cos(angle)*size,z=t.z+Math.sin(angle)*size;
    for(const offset of id==='prism'?[-.15,0,.15]:[0]) {
      this.projectiles.push({id:++this.serial,weapon:id,owner:t.id,x,y:2.25,z,
        vx:Math.cos(angle+offset)*w.speed,vz:Math.sin(angle+offset)*w.speed,vy:l?.vy??0,
        gravity:l?.gravity??0,age:0,life:l?.life??1.29,bounces:id==='ricochet'?2:0,
        pierces:id==='plasma'?3:0,touched:new Set(),child:false});
    }
    this.events.push({type:'shot',weapon:id,owner:t.id,x,y:2.25,z,angle});
    if(id==='meteor') this.events.push({type:'warning',weapon:id,x:x+Math.cos(angle)*w.speed*l.life,z:z+Math.sin(angle)*w.speed*l.life,duration:l.life});
    if(human&&t.ammo[id]===0) t.weapon='shell';
    return true;
  }
  damage(t,value,weapon,owner) {
    if(!t.alive||value<=0) return 0;
    const reduced=value*(1-Math.min(.66,t.armor+(t.mods?.armor??0)*PICKUP_VALUES.armor));
    const absorbed=Math.min(t.shield,reduced);
    t.shield-=absorbed;
    const applied=Math.min(t.hp,reduced-absorbed);
    t.hp-=applied;
    if(value>=4||absorbed>.3) {
      t.hit=this.time+.19;
      const source=this.tanks[owner];
      this.events.push({type:'hit',weapon,x:t.x,y:2.1,z:t.z,target:t.id,value:applied,absorbed,
        sourceX:source?.x??0,sourceZ:source?.z??0});
    }
    if(t.hp<=0) {
      t.alive=false;
      this.events.push({type:'destroy',weapon,x:t.x,y:2,z:t.z,target:t.id});
      if(t.id!==0&&t.team!==0) {
        if(this.tanks[owner]?.team===0){
          this.kills++;
          this.coins+=this.patrol?12:7;
        }
        this.spawnPickup(this.rand()<.67?'coin':'ammo',{x:t.x,z:t.z});
      }
    }
    return applied;
  }
  projectileImpact(shot,target) {
    const id=shot.weapon,w=WEAPONS[id],p=this.player,human=shot.owner===0;
    const hostilePower={easy:.39,normal:.41,hard:.46,custom:.40,patrol:.41}[this.levelId];
    const power=human?(1+this.profile.upgrades.power*.12+p.mods.power*PICKUP_VALUES.power):hostilePower;
    const impact={type:'impact',weapon:id,x:shot.x,y:Math.max(.35,shot.y),z:shot.z,angle:Math.atan2(shot.vz,shot.vx)};
    this.events.push(impact);
    const opponents=this.tanks.filter(tank=>this.isHostile(tank,shot.owner));
    let hitAmount=0;
    for(const tank of opponents) {
      const dist=distance(tank,shot);
      if(!tank.alive||(tank!==target&&dist>w.radius)) continue;
      if(shot.touched.has(tank.id)) continue;
      const scale=tank===target?1:1-.62*dist/w.radius;
      hitAmount+=this.damage(tank,w.damage*scale*power,id,shot.owner);
      shot.touched.add(tank.id);
      if(id==='ice') tank.slow=this.time+2.6;
      if(id==='vine') tank.root=this.time+1.75;
      if(id==='void'||id==='shockwave') {
        const impulse=id==='void'?-39:47;
        tank.vx+=(tank.x-shot.x)/(dist||1)*impulse;
        tank.vz+=(tank.z-shot.z)/(dist||1)*impulse;
      }
      if(id==='thunder') {
        const next=opponents.filter(other=>other.alive&&!shot.touched.has(other.id)&&distance(other,tank)<17).sort((a,b)=>distance(a,tank)-distance(b,tank))[0];
        if(next) {
          this.damage(next,w.damage*.55*power,id,shot.owner);
          shot.touched.add(next.id);
          this.events.push({type:'arc',weapon:id,x:tank.x,y:2.5,z:tank.z,end:{x:next.x,y:2.5,z:next.z}});
        }
      }
    }
    if(id==='drain'&&human&&hitAmount>0){
      const prior=p.hp;
      p.hp=Math.min(p.maxHP,p.hp+hitAmount*.48);
      if(p.hp>prior)impact.end={x:p.x,y:1.7,z:p.z};
    }
    if(['fire','acid','time','void'].includes(id)) {
      this.fields.push({id:++this.serial,weapon:id,x:shot.x,z:shot.z,radius:w.radius,
        power,owner:shot.owner,until:this.time+(id==='void'?1.8:4.1)});
    }
    if(id==='cluster'&&!shot.child) {
      for(let i=0;i<5;i++) {
        const angle=i*Math.PI*2/5;
        this.projectiles.push({...shot,id:++this.serial,child:true,x:shot.x,y:Math.max(1.2,shot.y),z:shot.z,
          age:0,life:.65,vx:Math.cos(angle)*14,vy:9,vz:Math.sin(angle)*14,gravity:43,touched:new Set()});
      }
    }
  }
  updateShots() {
    for(let i=this.projectiles.length-1;i>=0;i--) {
      const s=this.projectiles[i];
      s.age+=STEP;
      const oldX=s.x,oldZ=s.z;
      s.x+=s.vx*STEP;s.z+=s.vz*STEP;
      s.y+=s.vy*STEP-.5*s.gravity*STEP*STEP;s.vy-=s.gravity*STEP;
      const target=this.tanks.find(t=>t.alive&&this.isHostile(t,s.owner)&&!s.touched.has(t.id)&&s.y<4.2&&distance(t,s)<2.8);
      const cover=s.y<5&&this.blocked(s.x,s.z);
      if(s.bounces&&cover&&!target) {
        const obstacle=this.obstacles.find(([x,z,r])=>Math.hypot(s.x-x,s.z-z)<r);
        const nx=s.x-(obstacle?.[0]??0),nz=s.z-(obstacle?.[1]??0),len=Math.hypot(nx,nz)||1;
        const dot=(s.vx*nx+s.vz*nz)/len;
        s.vx-=2*dot*nx/len;s.vz-=2*dot*nz/len;s.x=oldX;s.z=oldZ;s.bounces--;
        this.events.push({type:'impact',weapon:s.weapon,x:s.x,y:s.y,z:s.z,angle:Math.atan2(s.vz,s.vx)});
        continue;
      }
      if(target||cover||s.y<.2||s.age>=s.life) {
        this.projectileImpact(s,target);
        if(target&&s.pierces>0) s.pierces--;
        else this.projectiles.splice(i,1);
      }
    }
  }
  updateFields() {
    for(let i=this.fields.length-1;i>=0;i--) {
      const f=this.fields[i];
      if(f.until<=this.time){this.fields.splice(i,1);continue;}
      for(const tank of this.tanks) {
        if(!tank.alive||!this.isHostile(tank,f.owner)||distance(tank,f)>=f.radius) continue;
        if(f.weapon==='fire'||f.weapon==='acid') this.damage(tank,(f.weapon==='fire'?12:8)*STEP*f.power,f.weapon,f.owner);
        if(f.weapon==='time'){tank.slow=this.time+.15;tank.cooldown+=STEP*.75;}
        if(f.weapon==='void'){tank.vx+=(f.x-tank.x)*STEP*5;tank.vz+=(f.z-tank.z)*STEP*5;}
      }
    }
  }
  updateAI(t) {
    let p=null,closest=Infinity;
    for(const rival of this.tanks){
      if(!rival.alive||!this.isHostile(rival,t.id))continue;
      const cost=distance(t,rival)*(rival.id===0&&this.rules!=='solo'?1.22:1);
      if(cost<closest){p=rival;closest=cost;}
    }
    if(!p)return;
    t.targetId=p.id;
    const dist=distance(t,p),angle=Math.atan2(p.z-t.z,p.x-t.x);
    t.yaw=angle;t.elev=0;
    const rangeToHold=t.role===1?36:t.role===2?22:26;
    const approach=dist>rangeToHold?1:dist<rangeToHold-8?-.55:0;
    const strafe=Math.sin(this.time*.85+t.id*1.7)*.65;
    let dx=Math.cos(angle)*approach-Math.sin(angle)*strafe,dz=Math.sin(angle)*approach+Math.cos(angle)*strafe;
    const blocker=this.obstacles.find(([x,z,r])=>Math.hypot(t.x+dx*6-x,t.z+dz*6-z)<r+4);
    if(blocker) {
      const away=Math.atan2(t.z-blocker[1],t.x-blocker[0]);
      const side=Math.sin(angle-away)>=0?1:-1;
      dx=Math.cos(away)*.46-Math.sin(away)*side;
      dz=Math.sin(away)*.46+Math.cos(away)*side;
    }
    this.move(t,dx,dz,this.level.speed*(t.role===1?.85:1.08));
    if(dist>65||t.cooldown>0) return;
    const canSee=!this.obstacles.some(([x,z,r])=>{
      const ax=p.x-t.x,az=p.z-t.z;
      const f=range(((x-t.x)*ax+(z-t.z)*az)/(dist**2||1),0,1);
      return Math.hypot(t.x+ax*f-x,t.z+az*f-z)<r;
    });
    const id=t.role===2&&this.levelId!=='easy'?'fire':t.role===1&&this.levelId==='hard'?'ice':'shell';
    if(canSee||id==='fire'){
      const attackAngle=angle+(this.rand()-.5)*(this.levelId==='easy'?.24:.14);
      if(this.fire(t,id,attackAngle,p)&&id!=='shell'){
        const lob=id==='fire'?this.lob(t,id,p):null;
        if(lob){
          const travel=3.25+WEAPONS[id].speed*lob.life;
          this.events.push({type:'warning',weapon:id,x:t.x+Math.cos(attackAngle)*travel,z:t.z+Math.sin(attackAngle)*travel,duration:lob.life});
        }
      }
    }
  }
  step(input={}) {
    if(this.result) return;
    this.time+=STEP;
    for(const t of this.tanks) t.cooldown=Math.max(0,t.cooldown-STEP);
    const p=this.player;
    if(input.aim&&distance(p,input.aim)>1) p.yaw=Math.atan2(input.aim.z-p.z,input.aim.x-p.x);
    const l=WEAPONS[p.weapon].trajectory==='直射'?null:this.lob(p,p.weapon,input.aim);
    p.elev=l?Math.atan2(l.vy,WEAPONS[p.weapon].speed):0;
    this.move(p,input.x||0,input.z||0,18*(1+this.profile.upgrades.speed*.08+p.mods.speed*PICKUP_VALUES.speed));
    this.collect();
    if(input.fire) this.fire(p,p.weapon,p.yaw,input.aim);
    for(const t of this.tanks) if(t.id&&t.alive)this.updateAI(t);
    this.updateShots();
    this.updateFields();
    if(this.pulse>0&&this.time>=this.pulse) {
      if(distance(p,{x:0,z:0})<11)this.damage(p,26,'thunder',-1);
      this.events.push({type:'impact',weapon:'thunder',x:0,y:.3,z:0});
      this.pulse=0;
    }
    if(this.levelId==='hard'&&this.time>=this.nextPulse) {
      this.nextPulse+=13;
      this.pulse=this.time+1.45;
      this.events.push({type:'warning',weapon:'thunder',x:0,z:0,duration:1.45});
    }
    if(this.time>=this.nextPickup) {
      const types=['coin','coin','ammo','ammo','repair','shield','armor','speed','power'];
      if(this.pickups.length<20) this.spawnPickup(types[Math.floor(this.rand()*types.length)],this.findPickupPosition());
      this.nextPickup=this.time+3+this.rand()*2.5;
    }
    if(this.patrol&&this.time>=this.nextSpawn)this.respawnPatrol();
    if(!p.alive)this.result='defeat';
    else if(!this.patrol&&this.enemies.every(tank=>!tank.alive))this.result='victory';
  }
  settle() {
    if(this.settled)return 0;
    this.settled=true;
    const won=this.result==='victory';
    const reward=this.coins+(won?this.level.reward:0);
    this.profile.coins+=reward;
    if(won)this.profile.clears[this.levelId]=(this.profile.clears[this.levelId]??0)+1;
    return reward;
  }
}
