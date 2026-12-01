import './realtime.css';
import { LEVELS, WEAPONS, UPGRADES, ITEMS, MAX_UPGRADE, upgradeCost } from './realtime-data.js';
import { PICKUPS } from './realtime-world.js';

const levelLabels = {easy:'簡單', normal:'普通', hard:'困難', custom:'自由關卡'};
const levelArt = {easy:'shore', normal:'ridge', hard:'fort', custom:'custom'};
const upgradeIcons = {power:'✦', armor:'⬟', health:'✚', speed:'»'};
const moneyFormatter = new Intl.NumberFormat('zh-TW');
const money = value => moneyFormatter.format(Math.floor(value ?? 0));
const weaponColor = value => typeof value === 'number' ? `#${value.toString(16).padStart(6,'0')}` : value || '#f8cf80';
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, letter => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[letter]);
const clock = seconds => `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(Math.floor(seconds % 60)).padStart(2,'0')}`;

function button(label, action, className = 'rt-secondary') {
  return `<button type="button" class="${className}" data-action="${action}">${label}</button>`;
}

function modeRow(id, level, selected, clears) {
  return `<button type="button" class="rt-mode ${levelArt[id]}" data-level="${id}" aria-pressed="${selected === id}" style="--mode:${weaponColor(level.accent)}">
    <span class="rt-terrain" aria-hidden="true"><i></i><i></i><i></i></span>
    <span class="rt-mode-copy"><strong>${escapeHTML(level.name)}</strong><small>${levelLabels[id]}${clears ? '・已通關' : ''}</small></span>
    <span class="rt-mode-count">${id === 'custom' ? '自訂' : `${level.enemies} 輛`}</span>
  </button>`;
}

export class CombatUI {
  constructor(container, actions) {
    this.actions = actions;
    this.element = document.createElement('div');
    this.element.className = 'rt-ui';
    this.element.innerHTML = '<section class="rt-screen"></section><div class="rt-overlay" hidden></div><div class="rt-toasts" aria-live="polite"></div><div class="rt-reticle" aria-hidden="true" hidden><i></i></div>';
    container.append(this.element);
    this.screen = this.element.querySelector('.rt-screen');
    this.overlay = this.element.querySelector('.rt-overlay');
    this.crosshair = this.element.querySelector('.rt-reticle');
    this.toasts = this.element.querySelector('.rt-toasts');
    this.selectedLevel = 'easy';
    this.enemyCount = LEVELS.custom?.enemies || 6;
    this.shopTab = 'upgrades';
    this.page = 'menu';
    this.muted = false;
    this.bind();
  }

  bind() {
    this.element.addEventListener('click', event => {
      const target = event.target.closest('button');
      if (!target || target.disabled) return;
      if (target.dataset.level) {
        const scroll = this.screen.querySelector('.rt-deploy')?.scrollTop || 0;
        this.selectedLevel = target.dataset.level;
        this.actions.previewLevel?.(this.selectedLevel);
        this.menu(this.profile);
        this.screen.querySelector('.rt-deploy').scrollTop = scroll;
        this.screen.querySelector(`[data-level="${this.selectedLevel}"]`)?.focus({preventScroll:true});
        return;
      }
      if (target.dataset.upgrade || target.dataset.item) {
        this.buy(target.dataset.upgrade || target.dataset.item, Boolean(target.dataset.upgrade));
        return;
      }
      if (target.dataset.weapon) {
        this.actions.selectWeapon?.(target.dataset.weapon);
        this.screen.querySelector('.rt-arsenal').hidden = true;
        this.screen.querySelector('[data-action="arsenal"]').setAttribute('aria-expanded','false');
        return;
      }
      this.action(target.dataset.action);
    });
    this.element.addEventListener('input', event => {
      if (event.target.id !== 'rt-enemy-count') return;
      this.enemyCount = Number(event.target.value);
      this.set('customCount', this.enemyCount);
    });
    this.overlay.addEventListener('keydown', event => {
      if (event.key !== 'Tab') return;
      const buttons = this.overlay.querySelectorAll('button:not(:disabled)');
      if (!buttons.length) return;
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    const release = () => this.releaseTouch();
    window.addEventListener('blur',release);
    document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
  }

  action(action) {
    switch (action) {
      case 'start': this.actions.start?.(this.selectedLevel, this.selectedLevel === 'custom' ? this.enemyCount : LEVELS[this.selectedLevel].enemies); break;
      case 'garage': this.showGarage(); break;
      case 'deploy': this.menu(this.profile); break;
      case 'upgrades': this.shopTab = 'upgrades'; this.renderShop(); break;
      case 'supplies': this.shopTab = 'supplies'; this.renderShop(); break;
      case 'less': this.adjustEnemies(-1); break;
      case 'more': this.adjustEnemies(1); break;
      case 'pause':
        if (this.actions.pause) this.actions.pause();
        else window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));
        break;
      case 'resume': this.dismiss(); this.actions.resume?.(); break;
      case 'retry': this.dismiss(); this.actions.retry?.(); break;
      case 'home': this.dismiss(); this.actions.home?.(); break;
      case 'sound': {
        const state = this.actions.toggleSound?.();
        this.muted = typeof state === 'boolean' ? !state : !this.muted;
        this.updateSound();
        break;
      }
      case 'heal': this.actions.heal?.(); break;
      case 'arsenal': {
        const tray = this.screen.querySelector('.rt-arsenal');
        if (!tray) break;
        tray.hidden = !tray.hidden;
        this.screen.querySelector('[data-action="arsenal"]').setAttribute('aria-expanded', String(!tray.hidden));
        break;
      }
    }
  }

  adjustEnemies(delta) {
    const slider = this.screen.querySelector('#rt-enemy-count');
    if (!slider) return;
    this.enemyCount = clamp(this.enemyCount + delta, Number(slider.min), Number(slider.max));
    slider.value = this.enemyCount;
    this.set('customCount', this.enemyCount);
  }

  header(active) {
    return `<header class="rt-topbar"><strong class="rt-brand">CRAZY TANKS <i>WILD TIDES</i></strong>
      <nav aria-label="主選單"><button type="button" data-action="deploy" aria-current="${active === 'menu' ? 'page' : 'false'}">關卡</button><button type="button" data-action="garage" aria-current="${active === 'garage' ? 'page' : 'false'}">車庫</button></nav>
      <div class="rt-top-actions"><span class="rt-wallet" aria-label="持有金幣">◈ <b data-slot="balance">${money(this.profile?.coins)}</b></span>${this.soundButton()}</div></header>`;
  }

  soundButton() {
    return '<button type="button" class="rt-icon rt-sound" data-action="sound" aria-label="靜音" aria-pressed="false" title="靜音">♪</button>';
  }

  updateSound() {
    this.element.querySelectorAll('.rt-sound').forEach(control => {
      control.setAttribute('aria-pressed',String(this.muted));
      control.title = this.muted ? '開啟音效' : '靜音';
      control.setAttribute('aria-label',control.title);
      control.textContent = this.muted ? '♪̸' : '♪';
    });
  }

  menu(profile) {
    this.dismiss();
    this.releaseTouch();
    this.profile = profile;
    this.page = 'menu';
    const level = LEVELS[this.selectedLevel];
    const max = LEVELS.custom?.maxEnemies || 18;
    const custom = this.selectedLevel === 'custom';
    const rows = Object.entries(LEVELS).map(([id, info]) => modeRow(id, info, this.selectedLevel, profile?.clears?.[id])).join('');
    this.screen.className = 'rt-screen rt-menu';
    this.screen.innerHTML = `${this.header('menu')}
      <main class="rt-deploy" aria-labelledby="rt-game-title">
        <div class="rt-title-block"><p class="rt-identity">即時坦克射擊</p><h1 id="rt-game-title">CRAZY<br><span>TANKS</span></h1><p class="rt-game-subtitle">狂野潮汐</p></div>
        <div class="rt-missions"><h2>選擇戰場</h2><div class="rt-mode-list" aria-label="選擇戰場">${rows}</div>
          <div class="rt-mission-detail"><p>${escapeHTML(level.subtitle)}</p>${custom ? `<label for="rt-enemy-count">敵軍數量 <output data-slot="customCount" for="rt-enemy-count">${this.enemyCount}</output></label><div class="rt-enemy-step"><button type="button" class="rt-icon" data-action="less" aria-label="減少一輛敵車">−</button><input id="rt-enemy-count" type="range" min="1" max="${max}" value="${this.enemyCount}"><button type="button" class="rt-icon" data-action="more" aria-label="增加一輛敵車">+</button></div>` : `<span>通關獎勵 <b>◈ ${money(level.reward)}</b></span>`}</div>
          ${button('出擊 <span aria-hidden="true">↗</span>', 'start', 'rt-primary rt-launch')}
        </div>
      </main>
      <aside class="rt-menu-note" aria-label="玩家戰車"><span>駕駛戰車</span><strong>ONYX</strong><i></i><span>霧黑・赤紅・金邊裝甲</span></aside>`;
    this.cache();
    this.updateSound();
  }

  showGarage() {
    this.page = 'garage';
    this.screen.className = 'rt-screen rt-menu rt-garage';
    this.screen.innerHTML = `${this.header('garage')}<main class="rt-workshop" aria-labelledby="rt-garage-title">
      <p class="rt-identity">ONYX</p><h1 id="rt-garage-title">整備車庫</h1>
      <div class="rt-shop-tabs" aria-label="整備項目">${button('永久升級','upgrades','rt-secondary')}${button('補給與彈藥','supplies','rt-secondary')}</div>
      <section class="rt-shop-content" aria-live="polite"></section>
    </main><aside class="rt-menu-note"><span>駕駛戰車</span><strong>ONYX</strong><i></i><span>霧黑・赤紅・金邊裝甲</span></aside>`;
    this.cache();
    this.renderShop();
    this.updateSound();
  }

  renderShop() {
    const list = this.screen.querySelector('.rt-shop-content');
    if (!list) return;
    const coins = this.profile?.coins ?? 0;
    for (const tab of ['upgrades','supplies']) {
      this.screen.querySelector(`[data-action="${tab}"]`)?.setAttribute('aria-pressed',String(this.shopTab === tab));
    }
    if (this.shopTab === 'upgrades') {
      list.innerHTML = '<p class="rt-shop-hint">升級會保留到下一場戰鬥。</p><div class="rt-stock-list">' + Object.entries(UPGRADES).map(([id, item]) => {
        const tier = this.profile?.upgrades?.[id] || 0;
        const cap = item.max ?? item.maxLevel ?? MAX_UPGRADE;
        const cost = upgradeCost(tier);
        const maxed = (cap != null && tier >= cap) || !Number.isFinite(cost);
        return `<article class="rt-stock"><span class="rt-stock-icon">${upgradeIcons[id]}</span><div><strong>${escapeHTML(item.name)} <small>Lv.${tier}</small></strong><p>${escapeHTML(item.desc)}</p></div><button type="button" data-upgrade="${id}" aria-label="升級${escapeHTML(item.name)}" ${maxed || coins < cost ? 'disabled' : ''}>${maxed ? '已滿級' : `◈ ${money(cost)}`}</button></article>`;
      }).join('') + '</div>';
    } else {
      list.innerHTML = '<p class="rt-shop-hint">購入的補給會帶進下一場。特殊彈藥每次射擊消耗一發。</p><div class="rt-stock-list">' + Object.entries(ITEMS).map(([id,item]) => {
        const weapon = WEAPONS[id];
        return `<article class="rt-stock"><span class="rt-stock-icon" style="--item:${weaponColor(weapon?.color)}">${escapeHTML(weapon?.icon || '✚')}</span><div><strong>${escapeHTML(item.name || weapon?.name)} <small>持有 ${this.profile?.stock?.[id] || 0}</small></strong><p>${escapeHTML(item.desc || weapon?.desc)}${item.qty ? `・每組 ${item.qty}` : ''}</p></div><button type="button" data-item="${id}" aria-label="購買${escapeHTML(item.name || weapon?.name)}" ${coins < item.price ? 'disabled' : ''}>◈ ${money(item.price)}</button></article>`;
      }).join('') + '</div>';
    }
    this.set('balance', money(coins));
  }

  buy(id, upgrade) {
    const response = upgrade ? this.actions.buyUpgrade?.(id) : this.actions.buyItem?.(id);
    if (response?.profile) this.profile = response.profile;
    if (response?.coins !== undefined) this.profile = response;
    const selector = `[data-${upgrade ? 'upgrade' : 'item'}="${id}"]`;
    const scroller = this.screen.querySelector('.rt-workshop');
    const scroll = scroller?.scrollTop;
    this.renderShop();
    if (scroller && scroll) scroller.scrollTop = scroll;
    this.screen.querySelector(selector)?.focus({preventScroll:true});
  }

  hud(world, profile) {
    this.dismiss();
    this.releaseTouch();
    this.page = 'hud';
    this.profile = profile;
    const level = LEVELS[world.levelId];
    this.screen.className = 'rt-screen rt-battle';
    this.screen.innerHTML = `<div class="rt-battle-top">
      <section class="rt-objective" aria-label="任務目標" style="--mode:${weaponColor(level?.accent)}"><strong>${escapeHTML(level?.name || '戰場')}</strong><div><span>敵軍</span> <b data-slot="alive"></b><span class="rt-obj-time" data-slot="time"></span></div></section>
      <section class="rt-hp" aria-label="戰車狀態"><div><strong>ONYX</strong><b data-slot="hp"></b></div><div class="rt-hp-track" role="progressbar" aria-label="生命值"><i></i></div><div class="rt-defenses"><span title="護盾">⬡ <b data-slot="shield">0</b></span><span title="裝甲減傷">⬟ <b data-slot="armor">0%</b></span></div></section>
      <div class="rt-match-utils"><span class="rt-wallet rt-earned">◈ <b data-slot="coins"></b></span>${this.soundButton()}<button type="button" class="rt-icon" data-action="pause" aria-label="暫停" title="暫停 (Esc)">Ⅱ</button></div>
    </div>
    <section class="rt-radar" aria-label="戰術雷達，紅點為敵軍，菱形為戰利品"><canvas width="160" height="160" aria-hidden="true"></canvas><small>戰術雷達</small></section>
    <div class="rt-hud-bottom"><div class="rt-mods" data-slot="mods" hidden></div><div class="rt-key-hints">WASD 移動 <i></i> 滑鼠瞄準 <i></i> 長按射擊 <i></i> Q／E 切彈</div>
      <div class="rt-arsenal" hidden><div class="rt-arsenal-head"><strong>彈藥選擇</strong><span>剩餘數量</span></div><div class="rt-ammo-list">${Object.entries(WEAPONS).map(([id,weapon]) => `<button type="button" data-weapon="${id}" style="--item:${weaponColor(weapon.color)}" title="${escapeHTML(weapon.desc)}"><span>${escapeHTML(weapon.icon)}</span><strong>${escapeHTML(weapon.name)}</strong><small data-slot="ammo-${id}"></small></button>`).join('')}</div></div>
      <div class="rt-active-weapon"><button type="button" class="rt-weapon-control" data-action="arsenal" aria-expanded="false" aria-label="切換彈藥"><i data-slot="weaponIcon"></i><span><strong data-slot="weaponName"></strong><small data-slot="trajectory"></small></span><b data-slot="ammo"></b><em>⌃</em></button><div class="rt-cooldown"><i></i></div></div>
      <button type="button" class="rt-icon rt-medkit" data-action="heal" aria-label="使用補血包" title="使用補血包 (H)">✚ <b data-slot="medkits"></b></button>
    </div>
    <div class="rt-sticks"><button type="button" class="rt-stick rt-move" aria-label="觸控移動"><i></i><span>移動</span></button><button type="button" class="rt-stick rt-aim" aria-label="觸控瞄準與射擊"><i>⊕</i><span>瞄準・射擊</span></button></div>`;
    this.cache();
    this.health = this.screen.querySelector('.rt-hp-track');
    this.radar = this.screen.querySelector('.rt-radar canvas').getContext('2d');
    this.cooldown = this.screen.querySelector('.rt-cooldown i');
    this.ammoOptions = Object.fromEntries([...this.screen.querySelectorAll('[data-weapon]')].map(el => [el.dataset.weapon, el]));
    this.lastWeapon = '';
    this.lastInventory = '';
    this.lastRefresh = -1;
    this.attachStick(this.screen.querySelector('.rt-move'), 'move');
    this.attachStick(this.screen.querySelector('.rt-aim'), 'aim');
    this.updateSound();
    this.refresh(world,profile);
  }

  attachStick(control, kind) {
    let captured = null;
    const knob = control.querySelector('i');
    const send = event => {
      const rect = control.getBoundingClientRect();
      const radius = rect.width * .31;
      const x = (event.clientX - rect.left - rect.width / 2) / radius;
      const z = (event.clientY - rect.top - rect.height / 2) / radius;
      const norm = Math.max(1,Math.hypot(x,z));
      knob.style.transform = `translate(${x / norm * radius}px,${z / norm * radius}px)`;
      if (kind === 'move') this.actions.move?.(x / norm, z / norm);
      if (kind === 'aim' && Math.hypot(x,z) > .15) {
        control.style.setProperty('--rt-aim-angle', `${Math.atan2(z,x)}rad`);
        control.classList.add('aim-direction');
        this.actions.aim?.(x / norm, z / norm);
      }
    };
    const release = event => {
      if (captured === null || (event && event.pointerId !== captured)) return;
      captured = null;
      knob.style.transform = '';
      control.classList.remove('held','aim-direction');
      if (kind === 'move') this.actions.move?.(0,0);
      else this.actions.fire?.(false);
    };
    this[`${kind}Release`] = release;
    control.addEventListener('pointerdown',event => {
      if (captured !== null || event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      captured = event.pointerId;
      control.setPointerCapture(event.pointerId);
      control.classList.add('held');
      send(event);
      if (kind === 'aim') this.actions.fire?.(true);
    });
    control.addEventListener('pointermove',event => { if (event.pointerId === captured) send(event); });
    for (const event of ['pointerup','pointercancel','lostpointercapture']) control.addEventListener(event,release);
  }

  releaseTouch() {
    this.moveRelease?.();
    this.aimRelease?.();
  }

  pause() {
    this.releaseTouch();
    this.showDialog('戰鬥暫停', 'WASD 移動，滑鼠瞄準，長按滑鼠或空白鍵連射。Q／E 切換彈藥，H 使用補血包。手機用左側移動、右側瞄準與射擊。',
      button('繼續戰鬥','resume','rt-primary') + this.soundButton() + button('返回基地','home'));
  }

  result(world, profile, reward) {
    this.profile = profile;
    this.releaseTouch();
    const victory = world.result === 'victory';
    const payout = typeof reward === 'number' ? reward : reward?.total ?? world.coins;
    this.showDialog(victory ? '戰場已肅清' : 'ONYX 已失去戰力', escapeHTML(LEVELS[world.levelId]?.name),
      button(victory ? '返回基地' : '再打一場', victory ? 'home' : 'retry','rt-primary') + button(victory ? '再次出擊' : '返回基地',victory ? 'retry' : 'home'),
      `<dl class="rt-debrief"><div><dt>擊破敵軍</dt><dd>${world.kills ?? 0}</dd></div><div><dt>戰鬥時間</dt><dd>${clock(world.time)}</dd></div><div><dt>帶回基地</dt><dd>◈ ${money(payout)}</dd></div></dl>`);
  }

  showDialog(title, copy, actions, extra='') {
    this.cursor(0,0,false);
    this.screen.inert = true;
    this.overlay.hidden = false;
    this.overlay.innerHTML = `<section class="rt-dialog" role="dialog" aria-modal="true" aria-labelledby="rt-dialog-title"><h2 id="rt-dialog-title">${title}</h2>${copy ? `<p>${copy}</p>` : ''}${extra}<div class="rt-dialog-actions">${actions}</div></section>`;
    this.updateSound();
    this.overlay.querySelector('button')?.focus();
  }

  dismiss() {
    this.screen.inert = false;
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
  }

  refresh(world,profile) {
    const oldCoins = this.profile?.coins;
    this.profile = profile;
    if (this.page === 'garage' && oldCoins !== profile?.coins) this.renderShop();
    if (this.page !== 'hud' || !world?.player) return;
    const p = world.player;
    const weapon = WEAPONS[p.weapon] || WEAPONS.shell;
    const owned = p.weapon === 'shell' ? Infinity : p.ammo?.[p.weapon] ?? 0;
    const ready = 1 - clamp((p.cooldown || 0) / (weapon.cooldown || .6),0,1);
    this.cooldown.style.transform = `scaleX(${ready})`;
    const frameTime = Math.floor(world.time * 12);
    if (frameTime === this.lastRefresh && this.lastWeapon === p.weapon) return;
    this.lastRefresh = frameTime;
    this.set('alive',world.enemies.reduce((n,enemy) => n + Number(enemy.alive),0));
    this.set('time',clock(world.time));
    this.drawRadar(world);
    this.set('hp',`${Math.ceil(Math.max(0,p.hp))}／${p.maxHP}`);
    this.health.querySelector('i').style.transform = `scaleX(${clamp(p.hp / p.maxHP,0,1)})`;
    this.health.setAttribute('aria-valuemax',String(p.maxHP));
    this.health.setAttribute('aria-valuenow',String(Math.ceil(Math.max(0,p.hp))));
    this.health.classList.toggle('critical',p.hp < p.maxHP * .28);
    this.set('shield',Math.ceil(p.shield || 0));
    this.set('armor',`${Math.round(Math.min(.66,(p.armor || 0) + (p.mods?.armor || 0) * .09) * 100)}%`);
    this.set('coins',money(world.coins));
    this.set('ammo',owned === Infinity ? '∞' : owned);
    const medkits = p.medkits ?? p.stock?.medkit ?? profile?.stock?.medkit ?? 0;
    this.set('medkits',medkits);
    this.screen.querySelector('[data-action="heal"]').disabled = !medkits || p.hp >= p.maxHP;
    const mods = Object.entries(p.mods || {}).filter(([,value]) => value > 0).map(([id,value]) => `${UPGRADES[id]?.name || id}↑${value > 1 ? ` ×${value}` : ''}`).join('　');
    this.set('mods',mods);
    this.refs.mods.hidden = !mods;
    if (this.lastWeapon !== p.weapon) {
      this.lastWeapon = p.weapon;
      this.set('weaponIcon',weapon.icon);
      this.set('weaponName',weapon.name);
      this.set('trajectory', weapon.trajectory === '直射' ? '直射' : `${weapon.trajectory}・拋物線`);
      this.screen.querySelector('.rt-active-weapon').style.setProperty('--item',weaponColor(weapon.color));
    }
    const inventory = Object.keys(WEAPONS).map(id => p.ammo?.[id] || 0).join(',') + p.weapon;
    if (inventory !== this.lastInventory) {
      this.lastInventory = inventory;
      for (const id of Object.keys(WEAPONS)) {
        const quantity = id === 'shell' ? '∞' : p.ammo?.[id] || 0;
        this.set(`ammo-${id}`,quantity);
        this.ammoOptions[id].disabled = quantity === 0;
        this.ammoOptions[id].setAttribute('aria-pressed',String(id === p.weapon));
      }
    }
  }

  drawRadar(world) {
    const ctx = this.radar;
    if (!ctx) return;
    const {x,z,yaw=0} = world.player;
    ctx.clearRect(0,0,160,160);
    ctx.strokeStyle = '#7ca5a075';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const radius of [25,48,69]) {
      ctx.moveTo(80+radius,80);
      ctx.arc(80,80,radius,0,Math.PI*2);
    }
    ctx.moveTo(10,80); ctx.lineTo(150,80);
    ctx.moveTo(80,10); ctx.lineTo(80,150);
    ctx.stroke();
    const point = (item,isEnemy) => {
      const dx = item.x-x, dz = item.z-z, distance = Math.hypot(dx,dz);
      if (!Number.isFinite(distance) || (!isEnemy && distance > 57)) return;
      const scale = Math.min(1.2,65/Math.max(1,distance));
      ctx.save();
      ctx.translate(80+dx*scale,80+dz*scale);
      ctx.fillStyle = isEnemy ? '#ff8979' : weaponColor(PICKUPS[item.kind]?.color ?? WEAPONS[item.weapon]?.color);
      if (isEnemy) {
        ctx.beginPath(); ctx.arc(0,0,distance>55?3.1:4.6,0,Math.PI*2); ctx.fill();
      } else {
        ctx.rotate(Math.PI/4); ctx.fillRect(-2.5,-2.5,5,5);
      }
      ctx.restore();
    };
    for (const item of world.pickups || []) point(item,false);
    for (const enemy of world.enemies) if (enemy.alive) point(enemy,true);
    ctx.save(); ctx.translate(80,80); ctx.rotate(yaw);
    ctx.fillStyle = '#a9f5dd'; ctx.beginPath(); ctx.moveTo(9,0); ctx.lineTo(-5,5); ctx.lineTo(-2,0); ctx.lineTo(-5,-5); ctx.closePath(); ctx.fill(); ctx.restore();
  }

  cache() {
    this.refs = Object.fromEntries([...this.screen.querySelectorAll('[data-slot]')].map(el => [el.dataset.slot,el]));
  }

  set(slot,value) {
    const element = this.refs?.[slot];
    if (element && element.textContent !== String(value)) element.textContent = value;
  }

  notify(message) {
    if (!message) return;
    while (this.toasts.children.length >= 2) this.toasts.firstElementChild.remove();
    const note = document.createElement('div');
    note.className = 'rt-toast';
    note.textContent = message;
    this.toasts.append(note);
    window.setTimeout(() => note.remove(),2700);
  }

  cursor(x,y,visible) {
    this.crosshair.hidden = !visible || this.page !== 'hud' || !this.overlay.hidden;
    if (!this.crosshair.hidden) this.crosshair.style.transform = `translate(${x}px,${y}px)`;
  }
}
