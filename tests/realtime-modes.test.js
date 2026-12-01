import assert from 'node:assert/strict';
import {test} from 'node:test';
import {CombatWorld,newProfile,STEP} from '../src/realtime-world.js';

test('free-for-all rivals target one another when nearer than the player', () => {
  const world=new CombatWorld('easy',undefined,newProfile(),52,'free-for-all');
  const [first,second,...others]=world.enemies;
  Object.assign(first,{x:-3,z:0});
  Object.assign(second,{x:3,z:0});
  Object.assign(world.player,{x:0,z:40});
  for(const tank of others)tank.alive=false;
  world.step();
  assert.equal(first.targetId,second.id);
  assert.equal(second.targetId,first.id);
  assert.equal(world.isHostile(first,second.id),true);
});

test('teams disregard friendly tanks and friendly shells', () => {
  const world=new CombatWorld('easy',undefined,newProfile(),121,'teams');
  const [ally]=world.allies;
  const [enemy]=world.enemies;
  assert.equal(world.isHostile(ally,world.player.id),false);
  assert.equal(world.isHostile(ally,enemy.id),true);
  assert.equal(world.isHostile(enemy,world.enemies[1].id),false);
  world.step();
  assert.ok(world.enemies.some(tank=>tank.targetId===ally.id));
  assert.ok(ally.targetId>0);
  const hp=ally.hp;
  world.projectileImpact({x:ally.x,y:2,z:ally.z,vx:10,vz:0,owner:0,weapon:'shell',touched:new Set()});
  assert.equal(ally.hp,hp);
});

test('patrol recycles enemy slots without finishing and banks earnings once', () => {
  const profile=newProfile();
  const world=new CombatWorld('patrol',undefined,profile,77,'free-for-all');
  const [first,second]=world.enemies;
  assert.equal(world.enemies.filter(tank=>tank.alive).length,2);
  world.damage(first,999,'shell',world.player.id);
  world.damage(second,999,'shell',world.player.id);
  const cash=world.coins;
  assert.ok(cash>0);
  const ticks=Math.ceil((world.nextSpawn+STEP)/STEP);
  for(let i=0;i<ticks;i++)world.step();
  assert.equal(world.result,null);
  assert.ok(world.enemies.some(tank=>tank.alive));
  const spawned=world.events.find(event=>event.type==='spawn');
  assert.ok(spawned);
  assert.ok(Math.hypot(spawned.x-world.player.x,spawned.z-world.player.z)>=32);
  assert.equal(world.settle(),cash);
  assert.equal(world.settle(),0);
  assert.equal(profile.coins,100+cash);
});
