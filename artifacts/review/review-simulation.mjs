import assert from 'node:assert/strict';
import {writeFile, mkdir} from 'node:fs/promises';
import path from 'node:path';
import {WEAPONS, LEVELS, ITEMS} from '../../src/realtime-data.js';
import {CombatWorld, STEP, newProfile, buyItem, buyUpgrade, loadProfile, saveProfile} from '../../src/realtime-world.js';

const out = process.argv[2] || 'artifacts/review';
await mkdir(out,{recursive:true});
const checks=[];
const record=(name,check)=>{
  try {checks.push({name,passed:true,evidence:check()});}
  catch(error){checks.push({name,passed:false,error:error.message});}
};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

record('Weapon catalogue and both trajectory styles',()=>{
  assert.equal(Object.keys(WEAPONS).length,15);
  assert.equal(Object.keys(ITEMS).length,15);
  const rows=Object.entries(WEAPONS).map(([id,w])=>({id,style:w.style,trajectory:w.trajectory,price:w.price}));
  assert.equal(new Set(rows.map(x=>x.style)).size,15);
  assert.deepEqual([...new Set(rows.map(x=>x.trajectory))].sort(),['拋射','直射','高拋'].sort());
  return rows;
});

record('Permanent upgrades and inventory persisted',()=>{
  const profile=newProfile();profile.coins=5000;
  for(const id of ['power','armor','health','speed']) assert.ok(buyUpgrade(profile,id));
  for(const id of Object.keys(ITEMS)) assert.ok(buyItem(profile,id));
  const storage=new Map(),adapter={getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)};
  saveProfile(adapter,profile);
  const restored=loadProfile(adapter),world=new CombatWorld('easy',4,restored,9);
  assert.equal(world.player.maxHP,132);
  assert.equal(world.player.armor,.05);
  assert.deepEqual(restored.upgrades,profile.upgrades);
  assert.deepEqual(restored.stock,profile.stock);
  assert.equal(restored.coins,profile.coins);
  const before=restored.stock.medkit;world.player.hp=51;assert.ok(world.heal());
  assert.equal(world.player.hp,96);assert.equal(restored.stock.medkit,before-1);
  return {appliedHP:world.player.maxHP,appliedArmor:world.player.armor,balance:restored.coins};
});

record('Pickup coins and layer changes update the run',()=>{
  const world=new CombatWorld('easy',4,newProfile(),11);
  const {x,z}=world.player;
  for(const item of ['coin','repair','shield','armor','speed','power','ammo']) world.spawnPickup(item,{x,z},'prism');
  world.player.hp=55;world.collect();
  assert.equal(world.coins,16);
  assert.equal(world.player.hp,85);
  assert.equal(world.player.shield,42);
  assert.deepEqual(world.player.mods,{armor:1,speed:1,power:1});
  assert.equal(world.player.weapon,'prism');assert.equal(world.player.ammo.prism,4);
  world.damage(world.player,20,'shell',1);
  assert.equal(world.player.hp,85);assert.ok(world.player.shield<42);
  return {coins:world.coins,hp:world.player.hp,shield:world.player.shield,mods:world.player.mods};
});

for(const id of Object.keys(WEAPONS)) record(`Weapon ${id}: launch, contact, inventory and signature effect`,()=>{
  const profile=newProfile();profile.stock[id]=2;
  const world=new CombatWorld('custom',2,profile,17),player=world.player;
  world.arena={...world.arena,cover:[]};world.pickups=[];
  Object.assign(player,{x:0,z:0,hp:32});
  const [target,next]=world.enemies;
  Object.assign(target,{x:24,z:0,hp:500});Object.assign(next,{x:27,z:9,hp:500});
  world.selectWeapon(id);
  assert.equal(player.weapon,id);
  assert.ok(world.fire(player,id,0,target));
  assert.equal(player.ammo[id],id==='shell'?Infinity:1);
  assert.equal(world.projectiles.length,id==='prism'?3:1);
  assert.equal(world.projectiles[0].gravity===0,WEAPONS[id].trajectory==='直射');
  for(let i=0;i<85;i++) {world.time+=STEP;world.updateShots();world.updateFields();}
  assert.ok(target.hp<500,`no contact damage for ${id}`);
  assert.ok(world.events.some(x=>x.type==='impact'&&x.weapon===id));
  if(id==='thunder') assert.ok(world.events.some(x=>x.type==='arc')&&next.hp<500);
  if(id==='ice') assert.ok(target.slow>world.time);
  if(id==='vine') assert.ok(target.root>world.time);
  if(id==='drain') assert.ok(player.hp>32);
  if(id==='meteor') assert.ok(world.events.some(x=>x.type==='warning'));
  if(['fire','acid','time','void'].includes(id)) assert.ok(world.fields.some(x=>x.weapon===id));
  if(id==='time') assert.ok(target.cooldown>0&&target.slow>world.time);
  if(id==='cluster') assert.ok(world.events.filter(x=>x.type==='impact').length>=6);
  if(id==='shockwave'||id==='void') assert.ok(Math.hypot(target.vx,target.vz)>5);
  return {hpRemaining:target.hp,playerHP:player.hp,activeField:world.fields.length,events:world.events.reduce((n,e)=>(n[e.type]=(n[e.type]||0)+1,n),{})};
});

record('Same update contains continuous movement and repeated shooting',()=>{
  const world=new CombatWorld('easy',4,newProfile(),44),start={...world.player};
  for(let i=0;i<180;i++) world.step({x:1,z:0,aim:{x:33,z:0},fire:true});
  assert.ok(distance(start,world.player)>15);
  assert.ok(world.shots>=4);
  assert.ok(world.events.filter(x=>x.type==='shot'&&x.owner!==0).length>0);
  return {distanceTravelled:distance(start,world.player),playerShots:world.shots,aiShots:world.events.filter(x=>x.type==='shot'&&x.owner!==0).length};
});

record('Enemy population and variation across 80 seeds',()=>{
  let invalid=0,closerThanSeven=0;
  for(let seed=1;seed<=80;seed++) for(const [id,level] of Object.entries(LEVELS)) {
    const world=new CombatWorld(id,18,newProfile(),seed);
    assert.equal(world.enemies.length,id==='custom'?18:level.enemies);
    invalid+=world.enemies.filter(tank=>world.blocked(tank.x,tank.z,2.7)).length;
    closerThanSeven+=world.enemies.filter((tank,index)=>world.enemies.slice(0,index).some(other=>distance(tank,other)<7)).length;
  }
  assert.equal(invalid,0);assert.equal(closerThanSeven,0);
  return {spawnCases:320,invalid,closerThanSeven};
});

record('Loss outcome, reward persists, settlement idempotent',()=>{
  const profile=newProfile(),world=new CombatWorld('hard',10,profile,18);
  const start=profile.coins;
  for(let i=0;i<60*90&&!world.result;i++) world.step({});
  assert.equal(world.result,'defeat');
  const reward=world.settle();assert.equal(profile.coins,start+reward);assert.equal(world.settle(),0);
  return {timeToDefeat:world.time,remainingHP:world.player.hp,reward};
});

record('Ricochet folds before impact and plasma pierces three targets',()=>{
  const profile=newProfile();profile.stock.ricochet=2;profile.stock.plasma=2;
  const world=new CombatWorld('custom',3,profile,17);
  world.arena={...world.arena,cover:[]};
  Object.assign(world.player,{x:50,z:14});
  world.fire(world.player,'ricochet',0,{x:68,z:14});
  for(let i=0;i<20;i++){world.time+=STEP;world.updateShots();}
  assert.ok(world.projectiles[0].vx<0&&world.projectiles[0].bounces===1);
  world.projectiles.length=0;
  Object.assign(world.player,{x:0,z:0,cooldown:0});
  world.enemies.forEach((enemy,index)=>Object.assign(enemy,{x:18+index*8,z:0,hp:130}));
  world.fire(world.player,'plasma',0,world.enemies[2]);
  for(let i=0;i<20;i++){world.time+=STEP;world.updateShots();}
  assert.ok(world.enemies.every(enemy=>enemy.hp<130));
  return {enemyHP:world.enemies.map(enemy=>enemy.hp)};
});

record('Victory through moving and firing against active AI',()=>{
  function play(seed) {
    const world=new CombatWorld('easy',4,newProfile(),seed);
    const start={...world.player};
    let closest=null, attackRange=0;
    for(let step=0;step<60*75&&!world.result;step++) {
      const p=world.player;
      const enemies=world.enemies.filter(tank=>tank.alive).sort((a,b)=>distance(p,a)-distance(p,b));
      closest=enemies.find(tank=>{
        const dx=tank.x-p.x,dz=tank.z-p.z;
        for(let t=.05;t<1;t+=.06) if(world.blocked(p.x+dx*t,p.z+dz*t)) return false;
        return true;
      })??enemies[0];
      if(!closest) break;
      attackRange=distance(p,closest);
      const a=Math.atan2(closest.z-p.z,closest.x-p.x);
      const choices=Array.from({length:12},(_,i)=>i/12*Math.PI*2).map(b=>{
        const x=p.x+Math.cos(b)*9,z=p.z+Math.sin(b)*9;
        if(world.blocked(x,z,2.8)) return {b,score:-1000};
        const gap=distance({x,z},closest);
        const dodge=enemies.reduce((sum,enemy)=>sum+Math.abs(Math.sin(b-Math.atan2(enemy.z-p.z,enemy.x-p.x)))*Math.max(0,1-distance(enemy,p)/56),0);
        let danger=0;
        for(const shot of world.projectiles) if(shot.owner!==0&&distance(shot,p)<31) {
          const t=.35, px=shot.x+shot.vx*t,pz=shot.z+shot.vz*t;
          danger+=Math.max(0,12-distance({x,z},{x:px,z:pz}));
        }
        return {b,score:-Math.abs(gap-22)*.13+2.4*dodge-danger*.66+Math.sin(world.time*.49+b-a)*.3};
      }).sort((a,b)=>b.score-a.score);
      const {b}=choices[0];
      if(p.hp<45) world.heal();
      const weapon=attackRange<27&&p.ammo.thunder>0?'thunder':'shell';
      world.selectWeapon(weapon);
      world.step({x:Math.cos(b),z:Math.sin(b),fire:attackRange<61,aim:{x:closest.x+closest.vx*attackRange/95,z:closest.z+closest.vz*attackRange/95}});
      world.events.length=0;
    }
    const reward=world.settle();
    return {seed,result:world.result,hp:world.player.hp,length:world.time,coins:world.coins,shots:world.shots,kills:world.kills,netDistance:distance(start,world.player),reward};
  }
  const rows=[17,55,99,204].map(play);
  assert.ok(rows.some(row=>row.result==='victory'),JSON.stringify(rows));
  assert.ok(rows.filter(row=>row.result==='victory').every(row=>row.kills===4&&row.reward>=90));
  return rows;
});

await writeFile(path.join(out,'review-simulation.json'),JSON.stringify({checks},null,2));
console.log(JSON.stringify(checks.map(({name,passed,error,evidence})=>({name,passed,error,evidence:typeof evidence==='object'?undefined:evidence})),null,2));
