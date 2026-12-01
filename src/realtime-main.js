import './realtime-layout.css';
import {CombatWorld,STEP,PICKUPS,PICKUP_VALUES,buyItem,buyUpgrade,loadProfile,saveProfile} from './realtime-world.js';
import {WEAPONS,LEVELS} from './realtime-data.js';
import {CombatView} from './realtime-view.js';
import {CombatVFX} from './realtime-vfx.js';
import {CombatUI} from './realtime-ui.js';
import {CombatAudio} from './realtime-audio.js';

const app=document.querySelector('#app');
app.innerHTML='<div class="battle-canvas" id="battle-canvas"></div><div id="battle-ui"></div><div class="battle-feedback" aria-hidden="true"></div><div class="battle-loot-label" aria-hidden="true" hidden><i></i><span></span><small></small></div>';
const canvasHost=document.querySelector('#battle-canvas');
const feedback=document.querySelector('.battle-feedback');
const lootLabel=document.querySelector('.battle-loot-label');
const [lootIcon,lootName,lootDistance]=lootLabel.children;
const threatLabel=document.createElement('span');
threatLabel.className='battle-threat';
threatLabel.textContent='➤';
threatLabel.setAttribute('aria-hidden','true');
threatLabel.hidden=true;
app.append(threatLabel);
const profile=loadProfile(localStorage);
const audio=new CombatAudio();
const view=new CombatView(canvasHost);
const vfx=new CombatVFX(view.scene);
const motionPreference=matchMedia('(prefers-reduced-motion: reduce)');
function applyMotionPreference(){
  view.reducedMotion=motionPreference.matches;
  vfx.setReducedMotion(motionPreference.matches);
}
applyMotionPreference();
motionPreference.addEventListener('change',applyMotionPreference);
const keys=new Set();
const pointer={active:false,x:0,y:0,fire:false};
const touchMove={x:0,z:0};
const touchAim={x:0,z:0};
const touchLook={id:null,x:0,y:0};
const weaponIds=Object.keys(WEAPONS);
let world, mode='menu', levelId='easy', enemyCount=4;
const cameraModes=['overhead','third','first'];
let cameraMode='overhead', lookYaw=0, lookPitch=0, matchRules='free-for-all';
let touchFire=false, shotTap=false, accumulator=0, clock=performance.now(), flashTime=0, seedOverride=null, screenshotPause=false;
let nextUi=0, savedShots=-1, renderedFrames=0;
const damageLabels=Array.from({length:12},()=>{
  const el=document.createElement('span');
  el.className='battle-damage';el.setAttribute('aria-hidden','true');el.hidden=true;app.append(el);
  return {el,life:0};
});
function clearDamageLabels(){
  for(const label of damageLabels){label.life=0;label.el.hidden=true;}
}

const actions={
  start:(id,count,rules)=>start(id,count,rules),
  camera:()=>cycleCamera(),
  previewLevel:id=>{if(mode==='menu')preview(id);},
  resume:()=>{mode='play';resetInput();ui.hud(world,profile);ui.setCameraMode?.(cameraMode);},
  retry:()=>start(levelId,enemyCount),
  home:()=>home(),
  buyUpgrade:id=>spend(buyUpgrade,id),
  buyItem:id=>spend(buyItem,id),
  selectWeapon:id=>{
    if(mode!=='play')return;
    const before=world.player.weapon;
    world.selectWeapon(id);
    if(world.player.weapon!==before)audio.cue('equip');
    ui.refresh(world,profile);
  },
  heal:()=>{
    if(mode!=='play')return;
    if(world.heal()){save();ui.refresh(world,profile);}
    else ui.notify(profile.stock.medkit?'生命已滿':'急救包已用完');
  },
  move:(x,z)=>{touchMove.x=x;touchMove.z=z;},
  fire:held=>{touchFire=held;if(held&&mode==='play')shotTap=true;},
  aim:(x,z)=>{touchAim.x=x;touchAim.z=z;pointer.active=false;},
  toggleSound:()=>audio.toggle(),
  pause:()=>pause(),
};
const ui=new CombatUI(document.querySelector('#battle-ui'),actions);

function save(){saveProfile(localStorage,profile);}
function spend(operation,id) {
  audio.unlock();
  const bought=operation(profile,id);
  if(bought)save();
  return bought;
}
function resetInput(){
  keys.clear();touchMove.x=touchMove.z=touchAim.x=touchAim.z=0;
  pointer.fire=touchFire=shotTap=false;pointer.active=false;
  stopTouchLook();
  if(document.pointerLockElement===view.canvas)document.exitPointerLock();
}
function runSeed(){return seedOverride??crypto.getRandomValues(new Uint32Array(1))[0];}
function start(id,count,rules=matchRules){
  if(mode==='play'||mode==='paused'){world.settle();save();}
  levelId=id;enemyCount=count;
  matchRules=rules;
  world=new CombatWorld(id,count,profile,runSeed(),rules);
  lookYaw=Math.atan2(-world.player.z,-world.player.x);
  world.player.yaw=lookYaw;lookPitch=cameraMode==='first'?.085:0;
  mode='play';resetInput();audio.unlock();accumulator=0;vfx.reset();flashTime=0;savedShots=0;
  clearDamageLabels();
  view.setArena(world.levelId,world.tanks);
  view.setCameraMode(cameraMode);
  ui.hud(world,profile);
  ui.setCameraMode?.(cameraMode);
}
function cycleCamera(){
  if(mode!=='play')return cameraMode;
  stopTouchLook();
  cameraMode=cameraModes[(cameraModes.indexOf(cameraMode)+1)%cameraModes.length];
  lookYaw=world.player.yaw;
  lookPitch=cameraMode==='first'?.085:0;
  view.setCameraMode(cameraMode);
  ui.setCameraMode?.(cameraMode);
  pointer.active=false;
  if(cameraMode==='overhead'&&document.pointerLockElement===view.canvas)document.exitPointerLock();
  return cameraMode;
}
function home(){
  if(world&&mode!=='menu'){world.settle();save();}
  mode='menu';resetInput();vfx.reset();flashTime=0;
  clearDamageLabels();
  preview(ui.selectedLevel||'easy');ui.menu(profile);
}
function preview(id){
  world=new CombatWorld(id,4,profile,92671);
  for(const tank of world.enemies)tank.alive=false;
  world.pickups.length=0;
  world.player.heading=-.52;world.player.yaw=.23;world.player.elev=.03;
  view.setArena(world.levelId,world.tanks,'menu');
  view.setCameraMode('overhead');
}
function pause(){
  if(mode!=='play')return;
  mode='paused';resetInput();ui.pause();
}
function chooseWeapon(step){
  const allowed=weaponIds.filter(id=>world.player.ammo[id]>0);
  const index=allowed.indexOf(world.player.weapon);
  actions.selectWeapon(allowed[(index+step+allowed.length)%allowed.length]);
}
function rotateLook(yaw,pitch){
  lookYaw+=yaw;
  lookPitch=Math.max(-.25,Math.min(.42,lookPitch+pitch));
}
function input(){
  const x=(keys.has('KeyD')||keys.has('ArrowRight')?1:0)-(keys.has('KeyA')||keys.has('ArrowLeft')?1:0)+touchMove.x;
  const z=(keys.has('KeyS')||keys.has('ArrowDown')?1:0)-(keys.has('KeyW')||keys.has('ArrowUp')?1:0)+touchMove.z;
  const p=world.player;
  const fire=pointer.fire||touchFire||keys.has('Space')||shotTap;
  if(cameraMode!=='overhead'){
    const keyboardTurn=(keys.has('ArrowRight')?1:0)-(keys.has('ArrowLeft')?1:0);
    const stick=touchLook.id===null;
    rotateLook(((stick?touchAim.x:0)*2.45+keyboardTurn*1.9)*STEP,stick?touchAim.z*STEP*1.25:0);
    view.setCameraPitch?.(lookPitch);
    const dx=Math.cos(lookYaw),dz=Math.sin(lookYaw);
    const distance=Math.max(12,Math.min(77,38-lookPitch*54));
    const side=(keys.has('KeyD')?1:0)-(keys.has('KeyA')?1:0)+touchMove.x;
    return {x:-z*dx-side*dz,z:-z*dz+side*dx,aim:{x:p.x+dx*distance,z:p.z+dz*distance},fire};
  }
  let aim=pointer.active?view.worldPoint(pointer.x,pointer.y):null;
  if(Math.hypot(touchAim.x,touchAim.z)>.13)aim={x:p.x+touchAim.x*42,z:p.z+touchAim.z*42};
  if(!aim&&Math.hypot(x,z)>.15&&matchMedia('(pointer: coarse)').matches)aim={x:p.x+x*32,z:p.z+z*32};
  return {x,z,aim,fire};
}
function handleEvents(){
  for(const e of world.events) {
    vfx.trigger(e);view.event(e);audio.play(e,world.player);
    if(e.type==='hit'&&e.target===0){
      flashTime=.21;
      const angle=worldBearing(e.sourceX,e.sourceZ);
      if(Number.isFinite(angle))ui.showHitDirection?.(angle,Math.min(1,.45+(e.value+e.absorbed)/60));
    }
    if(e.type==='hit'&&e.value+e.absorbed>=1){
      const label=damageLabels.find(item=>item.life<=0)??damageLabels[0];
      label.life=.65;label.x=e.x;label.z=e.z;
      label.el.textContent=e.absorbed>e.value?'⬡ '+Math.round(e.absorbed):'−'+Math.round(e.value);
      label.el.style.color=e.absorbed>e.value?'#8deaff':e.target===0?'#ffad98':'#fff5cf';
    }
    if(e.type==='pickup')ui.notify(e.text);
    if(e.type==='warning'&&e.weapon==='thunder')ui.notify('能源脈衝預警｜離開中央區域');
  }
  world.events.length=0;
}
function worldBearing(x,z){
  const p=world.player,dx=x-p.x,dz=z-p.z;
  if(!Number.isFinite(dx+dz)||dx*dx+dz*dz<.25)return NaN;
  if(cameraMode!=='overhead'){
    const forwardX=Math.cos(p.yaw),forwardZ=Math.sin(p.yaw);
    return Math.atan2(-dx*forwardX-dz*forwardZ,-dx*forwardZ+dz*forwardX);
  }
  const origin=view.project(p.x,p.z,0),source=view.project(x,z,0);
  return Math.atan2(source.y-origin.y,source.x-origin.x);
}
function drawDamage(dt){
  for(const label of damageLabels){
    if(label.life<=0){label.el.hidden=true;continue;}
    label.life-=dt;
    const point=view.project(label.x,label.z,4.2+(.65-label.life)*4);
    label.el.hidden=mode==='paused'||label.life<=0||!point.visible;
    label.el.style.opacity=String(Math.min(1,label.life*3));
    label.el.style.transform=`translate(${point.x}px,${point.y}px) translate(-50%,-100%)`;
  }
}
function drawOffscreenThreat(){
  threatLabel.hidden=true;
  if(mode!=='play')return;
  const p=world.player;
  let nearest=30;
  let incoming;
  for(const shot of world.projectiles){
    if(!world.isHostile(p,shot.owner)||shot.y>8)continue;
    const dx=p.x-shot.x,dz=p.z-shot.z;
    const vz=shot.vz-p.vz,vx=shot.vx-p.vx;
    const arrival=(dx*vx+dz*vz)/(vx*vx+vz*vz||1);
    const dist=Math.hypot(dx,dz);
    if(dist>=nearest||arrival<=0||arrival>Math.min(.55,shot.life-shot.age)||Math.hypot(dx-arrival*vx,dz-arrival*vz)>4.5)continue;
    const contactHeight=shot.y+shot.vy*arrival-.5*shot.gravity*arrival**2;
    if(contactHeight<.2||contactHeight>4.2)continue;
    const point=view.project(shot.x,shot.z,shot.y);
    if(point.visible&&point.x>=20&&point.x<=innerWidth-20&&point.y>=115&&point.y<=innerHeight-120)continue;
    nearest=dist;incoming=shot;
  }
  if(!incoming)return;
  const center=cameraMode==='first'?{x:innerWidth/2,y:innerHeight/2}:view.project(p.x,p.z,1.4);
  const angle=worldBearing(incoming.x,incoming.z);
  if(!Number.isFinite(angle))return;
  const x=Math.max(24,Math.min(innerWidth-24,center.x+Math.cos(angle)*75));
  const y=Math.max(130,Math.min(innerHeight-145,center.y+Math.sin(angle)*75));
  threatLabel.style.transform=`translate(${x}px,${y}px) translate(-50%,-50%) rotate(${angle}rad)`;
  threatLabel.hidden=false;
}
function showNearbyLoot(){
  lootLabel.hidden=true;
  if(mode!=='play') return;
  let pickup,point,nearest=22**2;
  for(const item of world.pickups){
    const d=(item.x-world.player.x)**2+(item.z-world.player.z)**2;
    if(d>=nearest)continue;
    const projected=view.project(item.x,item.z,3.85);
    if(!projected.visible||projected.x<50||projected.x>innerWidth-50||projected.y<112||projected.y>innerHeight-138)continue;
    nearest=d;pickup=item;point=projected;
  }
  if(!pickup)return;
  const metadata=pickup.weapon?WEAPONS[pickup.weapon]:PICKUPS[pickup.kind];
  lootLabel.hidden=false;
  if(lootName.textContent!==metadata.name){
    lootIcon.textContent=metadata.icon;
    lootName.textContent=metadata.name;
    lootLabel.style.setProperty('--loot-color','#'+metadata.color.toString(16).padStart(6,'0'));
  }
  const detail=pickup.weapon?`+${PICKUP_VALUES.ammo}`:`${Math.round(Math.sqrt(nearest))} m`;
  if(lootDistance.textContent!==detail)lootDistance.textContent=detail;
  const labelX=Math.max(84,Math.min(innerWidth-84,point.x));
  lootLabel.style.transform=`translate(${labelX}px,${point.y}px) translate(-50%,-100%)`;
}
function frame(now){
  const dt=Math.min(.09,(now-clock)/1000);clock=now;
  if(mode==='play'&&!screenshotPause) {
    accumulator+=dt;
    while(accumulator>=STEP){
      world.step(input());shotTap=false;accumulator-=STEP;
      if(world.result){accumulator=0;break;}
    }
    handleEvents();
    if(world.shots!==savedShots){savedShots=world.shots;save();}
    if(world.result){
      const reward=world.settle();save();mode='result';resetInput();ui.result(world,profile,reward);
      audio.cue(world.result);
    }
    if(mode==='play'&&now>=nextUi){nextUi=now+55;ui.refresh(world,profile);}
  }
  const activeDt=mode==='paused'||screenshotPause?0:dt;
  vfx.update(activeDt,world,cameraMode==='first'&&mode!=='menu');
  audio.update(world.player, mode==='play'&&!screenshotPause);
  view.render(world,activeDt);
  renderedFrames++;
  if(mode==='play'&&cameraMode!=='overhead'){
    const p=world.player, d=Math.max(12,Math.min(77,38-lookPitch*54));
    const straight=WEAPONS[p.weapon].trajectory==='直射';
    const aim=view.project(p.x+Math.cos(p.yaw)*d,p.z+Math.sin(p.yaw)*d,straight?2.25:0);
    ui.cursor?.(aim.x,aim.y,aim.visible&&aim.x>=0&&aim.x<=innerWidth&&aim.y>=0&&aim.y<=innerHeight);
  }
  drawDamage(activeDt);
  drawOffscreenThreat();
  showNearbyLoot();
  flashTime=Math.max(0,flashTime-activeDt);
  feedback.style.opacity=String(flashTime*.95);
  requestAnimationFrame(frame);
}

const moveCodes=['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
window.addEventListener('keydown',event=>{
  if(event.code==='Escape'){
    if(ui.guideOpen)ui.closeGuide();
    else if(mode==='paused')actions.resume();
    else if(mode==='play')pause();
    return;
  }
  if(mode!=='play'||event.target.matches?.('input,select,textarea'))return;
  const code=event.code;
  if(moveCodes.includes(code)||code==='Space') {
    event.preventDefault();keys.add(code);
    if(code==='Space'&&!event.repeat)shotTap=true;
  }
  if(event.repeat)return;
  if(code==='KeyQ'||code==='KeyE')chooseWeapon(code==='KeyQ'?-1:1);
  if(code==='KeyH')actions.heal();
  if(code==='KeyV')cycleCamera();
  if(/^Digit[1-9]$/.test(code))actions.selectWeapon(weaponIds[Number(code.slice(-1))-1]);
});
window.addEventListener('keyup',event=>keys.delete(event.code));
window.addEventListener('pointermove',event=>{
  if(mode!=='play'||event.pointerType==='touch')return;
  if(cameraMode!=='overhead'){
    if(document.pointerLockElement!==view.canvas&&event.target.closest?.('button,input,select,a,[role="dialog"]'))return;
    rotateLook(Math.max(-100,Math.min(100,event.movementX||0))*.0038,(event.movementY||0)*.0027);
    return;
  }
  pointer.x=event.clientX;pointer.y=event.clientY;pointer.active=true;
  ui.cursor?.(pointer.x,pointer.y,true);
});
function stopTouchLook(){
  const {id}=touchLook;
  touchLook.id=null;
  if(id!==null&&view.canvas.hasPointerCapture(id))view.canvas.releasePointerCapture(id);
}
view.canvas.addEventListener('pointerdown',event=>{
  if(mode!=='play'||cameraMode!=='third'||event.pointerType!=='touch'||touchLook.id!==null)return;
  event.preventDefault();
  touchLook.id=event.pointerId;
  touchLook.x=event.clientX;
  touchLook.y=event.clientY;
  view.canvas.setPointerCapture(event.pointerId);
});
view.canvas.addEventListener('pointermove',event=>{
  if(event.pointerId!==touchLook.id)return;
  rotateLook((event.clientX-touchLook.x)*.0075,(event.clientY-touchLook.y)*.0048);
  touchLook.x=event.clientX;
  touchLook.y=event.clientY;
});
view.canvas.addEventListener('contextmenu',event=>{
  if(mode==='play'&&cameraMode==='third')event.preventDefault();
});
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  view.canvas.addEventListener(type,event=>{if(event.pointerId===touchLook.id)stopTouchLook();});
}
function firePointer(event){
  if(mode!=='play'||event.pointerType==='touch'||event.button!==0)return;
  if(event.target.closest('button,input,select,a,[role="dialog"]')) return;
  event.preventDefault();audio.unlock();
  if(cameraMode!=='overhead'&&document.pointerLockElement!==view.canvas&&view.canvas.requestPointerLock){
    try{view.canvas.requestPointerLock()?.catch(()=>{});}catch{}
  }
  pointer.x=event.clientX;pointer.y=event.clientY;pointer.active=true;pointer.fire=true;shotTap=true;
}
app.addEventListener('pointerdown',firePointer);
function releaseFirePointer(event){
  if(event.pointerType!=='touch')pointer.fire=false;
}
window.addEventListener('pointerup',releaseFirePointer);
window.addEventListener('pointercancel',releaseFirePointer);
document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement)pointer.fire=false;});
window.addEventListener('blur',()=>{resetInput();if(mode==='play')pause();});
document.addEventListener('visibilitychange',()=>{if(document.hidden&&mode==='play')pause();});
window.addEventListener('pagehide',()=>{
  if(world&&mode!=='menu'){world.settle();save();}
});
window.addEventListener('pageshow',event=>{
  if(event.persisted&&world?.settled&&mode!=='menu')home();
});

// Inspector hooks are opt-in for browser QA and never used by the input path.
if(new URLSearchParams(location.search).has('qa')) {
  window.__GAME_TEST__={
    seed:value=>{seedOverride=value>>>0;},
    setState:state=>{
      if(state==='menu')home();
      else if(Object.hasOwn(LEVELS,state))start(state,state==='custom'?12:undefined);
      else if(state==='active-play')start('normal');
      else throw Error('Unknown state '+state);
      return {state};
    },
    setPausedForScreenshot:value=>{screenshotPause=Boolean(value);},
    diagnostics:()=>view.stats,
    renderedFrames:()=>renderedFrames,
    audio:()=>audio.inspect(),
    project:(x,z)=>view.project(x,z),
    opponents:()=>world.enemies.filter(tank=>tank.alive).map(({x,z,hp})=>({x,z,hp})),
    inspect:()=>({mode,position:{x:world.player.x,z:world.player.z},hp:world.player.hp,ammo:{...world.player.ammo},weapon:world.player.weapon,
      shots:world.shots,kills:world.kills,coins:world.coins,time:world.time,enemyCount:world.enemyCount,levelId:world.levelId,
      rules:world.rules,patrol:world.patrol,reinforcements:world.reinforcements,camera:cameraMode,yaw:world.player.yaw,pitch:lookPitch,
      teams:world.tanks.map(({id,team,alive,targetId})=>({id,team,alive,targetId})),
      stock:{...profile.stock},balance:profile.coins,stats:view.stats}),
  };
  window.__THREE_GAME_TEST_HOOKS__=window.__GAME_TEST__;
  window.__THREE_GAME_DIAGNOSTICS__={get renderer(){return view.stats;}};
}

home();
requestAnimationFrame(frame);
