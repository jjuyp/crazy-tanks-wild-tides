import './realtime.css';
import { LEVELS, WEAPONS, UPGRADES, ITEMS, MAX_UPGRADE, upgradeCost } from './realtime-data.js';
import { PICKUP_VALUES, PICKUPS } from './realtime-world.js';

const levelLabels = {easy:'簡單', normal:'普通', hard:'困難', custom:'自訂對戰', patrol:'探索與採集'};
const levelArt = {easy:'shore', normal:'ridge', hard:'fort', custom:'custom', patrol:'patrol'};
const upgradeIcons = {power:'✦', armor:'⬟', health:'✚', speed:'»'};
const cameraModes = {
  overhead:{name:'俯視',icon:'⌂',desc:'從上方觀察敵車、掩體和地面補給。'},
  first:{name:'第一人稱',icon:'⊕',desc:'從駕駛位置瞄準，準星弧線顯示裝填進度。'},
  third:{name:'第三人稱',icon:'◉',desc:'從車後跟拍。移動滑鼠或按住右鍵拖曳可轉向，觸控時直接拖曳戰場畫面。'},
};
const combatRules = {
  'free-for-all':{name:'各自混戰',desc:'每輛坦克都有自己的陣營，敵方 AI 也會交火。'},
  teams:{name:'分隊對戰',desc:'友軍與你共同作戰。雷達的青色方塊代表友軍。'},
  solo:{name:'單兵迎戰',desc:'獨自迎戰同一陣營的敵方坦克。'},
};
const percent = value => Math.round(value*100);
const lootGuide = {
  coin:{icon:'$',desc:`取得 ${PICKUP_VALUES.coin} 枚金幣，結算後可購買補給或永久升級。`},
  repair:{icon:'✚',desc:`立即修復 ${PICKUP_VALUES.repair} 點生命。`},
  shield:{icon:'◈',desc:`增加 ${PICKUP_VALUES.shield} 點護盾，優先吸收傷害。上限 ${PICKUP_VALUES.maxShield} 點。`},
  armor:{icon:'▰',desc:`每層減傷 +${percent(PICKUP_VALUES.armor)}%。本場最多 ${PICKUP_VALUES.maxStacks} 層。`},
  speed:{icon:'»',desc:`每層移動速度 +${percent(PICKUP_VALUES.speed)}%。本場最多 ${PICKUP_VALUES.maxStacks} 層。`},
  power:{icon:'ϟ',desc:`每層砲擊傷害 +${percent(PICKUP_VALUES.power)}%。本場最多 ${PICKUP_VALUES.maxStacks} 層。`},
  ammo:{icon:'▥',name:'特殊彈藥',color:'#e9b5ff',desc:`取得並裝填 ${PICKUP_VALUES.ammo} 發特殊彈。彈架會依彈種變色。`},
};
const guideTabs = {controls:'操作與模式', pickups:'戰地道具', ammo:'彈藥圖鑑'};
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
    <span class="rt-mode-count">${id === 'patrol' ? '∞' : id === 'custom' ? '自訂' : `${level.enemies} 輛`}</span>
  </button>`;
}

export class CombatUI {
  constructor(container, actions) {
    this.actions = actions;
    this.element = document.createElement('div');
    this.element.className = 'rt-ui';
    this.element.innerHTML = '<section class="rt-screen"></section><div class="rt-overlay" hidden></div><div class="rt-toasts" aria-live="polite"></div><div class="rt-reticle" aria-hidden="true" hidden><i></i><span></span></div><div class="rt-hit-direction" aria-hidden="true"><i></i></div>';
    container.append(this.element);
    this.screen = this.element.querySelector('.rt-screen');
    this.overlay = this.element.querySelector('.rt-overlay');
    this.crosshair = this.element.querySelector('.rt-reticle');
    this.hitDirection = this.element.querySelector('.rt-hit-direction');
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    this.toasts = this.element.querySelector('.rt-toasts');
    this.selectedLevel = 'easy';
    this.enemyCount = LEVELS.custom?.enemies || 6;
    this.shopTab = 'upgrades';
    this.rules = 'free-for-all';
    this.cameraMode = 'overhead';
    this.guideOpen = false;
    this.guideTab = 'controls';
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
      if (target.dataset.rules) {
        this.rules = target.dataset.rules;
        this.updateRules();
        return;
      }
      if (target.dataset.guideTab) {
        this.guideTab = target.dataset.guideTab;
        this.showGuide();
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
      const controls = this.overlay.querySelectorAll('button:not(:disabled), [tabindex="0"]');
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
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
      case 'start': this.actions.start?.(this.selectedLevel, this.selectedLevel === 'custom' ? this.enemyCount : LEVELS[this.selectedLevel].enemies, this.rules); break;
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
      case 'guide':
        this.guideTrigger = this.element.querySelector(`${this.page === 'hud' ? '.rt-overlay' : '.rt-screen'} [data-action="guide"]`);
        this.showGuide();
        break;
      case 'close-guide': this.closeGuide(); break;
      case 'camera': this.setCameraMode(this.actions.camera?.()); break;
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
      <nav aria-label="主選單"><button type="button" data-action="deploy" aria-current="${active === 'menu' ? 'page' : 'false'}">關卡</button><button type="button" data-action="garage" aria-current="${active === 'garage' ? 'page' : 'false'}">車庫</button><button type="button" data-action="guide" aria-haspopup="dialog">指南</button></nav>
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
    const patrol = this.selectedLevel === 'patrol';
    const rows = Object.entries(LEVELS).map(([id, info]) => modeRow(id, info, this.selectedLevel, profile?.clears?.[id])).join('');
    this.screen.className = 'rt-screen rt-menu';
    this.screen.innerHTML = `${this.header('menu')}
      <main class="rt-deploy" aria-labelledby="rt-game-title">
        <div class="rt-title-block"><p class="rt-identity">即時坦克射擊</p><h1 id="rt-game-title">CRAZY<br><span>TANKS</span></h1><p class="rt-game-subtitle">狂野潮汐</p></div>
        <div class="rt-missions"><h2>選擇戰場</h2><div class="rt-mode-list" aria-label="選擇戰場">${rows}</div>
          <div class="rt-mission-detail"><p>${escapeHTML(level.subtitle)}</p>${custom ? `<label for="rt-enemy-count">敵軍數量 <output data-slot="customCount" for="rt-enemy-count">${this.enemyCount}</output></label><div class="rt-enemy-step"><button type="button" class="rt-icon" data-action="less" aria-label="減少一輛敵車">−</button><input id="rt-enemy-count" type="range" min="1" max="${max}" value="${this.enemyCount}"><button type="button" class="rt-icon" data-action="more" aria-label="增加一輛敵車">+</button></div>` : patrol ? '' : `<span>通關獎勵 <b>◈ ${money(level.reward)}</b></span>`}</div>
          <section class="rt-rules" aria-label="交戰規則"><div>${Object.entries(combatRules).map(([id,rule]) => `<button type="button" data-rules="${id}" aria-pressed="${id === this.rules}">${rule.name}</button>`).join('')}</div><p data-slot="ruleDescription" aria-live="polite">${combatRules[this.rules].desc}</p></section>
          ${button(`${patrol ? '開始巡遊' : '出擊'} <span aria-hidden="true">↗</span>`, 'start', 'rt-primary rt-launch')}
        </div>
      </main>
      <aside class="rt-menu-note" aria-label="玩家戰車"><span>駕駛戰車</span><strong>ONYX</strong><i></i><span>霧黑・赤紅・金邊裝甲</span></aside>`;
    this.cache();
    this.updateSound();
  }

  updateRules() {
    this.screen.querySelectorAll('[data-rules]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.rules === this.rules)));
    this.set('ruleDescription', combatRules[this.rules].desc);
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
      <section class="rt-objective" aria-label="任務目標" style="--mode:${weaponColor(level?.accent)}"><strong>${escapeHTML(level?.name || '戰場')}</strong><div>${world.patrol ? '<span>擊破</span> <b data-slot="kills"></b><span class="rt-obj-time" title="無時間限制">∞</span>' : '<span>敵軍</span> <b data-slot="alive"></b><span class="rt-obj-time" data-slot="time"></span>'}<span class="rt-rule-badge">${combatRules[world.rules]?.name ?? ''}</span></div></section>
      <section class="rt-hp" aria-label="戰車狀態"><div><strong>ONYX</strong><b data-slot="hp"></b></div><div class="rt-hp-track" role="progressbar" aria-label="生命值"><i></i></div><div class="rt-defenses"><span title="護盾">⬡ <b data-slot="shield">0</b></span><span title="裝甲減傷">⬟ <b data-slot="armor">0%</b></span></div></section>
      <div class="rt-match-utils"><span class="rt-wallet rt-earned" title="本場可帶回車庫的金幣">◈ <b data-slot="coins"></b></span><button type="button" class="rt-icon rt-camera" data-action="camera"><i aria-hidden="true"></i><span></span></button>${this.soundButton()}<button type="button" class="rt-icon" data-action="pause" aria-label="暫停" title="暫停 (Esc)">Ⅱ</button></div>
    </div>
    <section class="rt-radar" aria-label="戰術雷達，圓點為敵軍，青色方塊為友軍，菱形為戰利品"><canvas width="160" height="160" aria-hidden="true"></canvas><small>戰術雷達</small></section>
    <div class="rt-hud-bottom"><div class="rt-mods" data-slot="mods" hidden></div><div class="rt-key-hints">WASD 移動 <i></i> 滑鼠瞄準 <i></i> 長按射擊 <i></i> Q／E 切彈 <i></i> V 切視角</div>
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
    this.setCameraMode(this.cameraMode);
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
      if (kind === 'aim') {
        const active = Math.hypot(x,z) > .15;
        if (active) control.style.setProperty('--rt-aim-angle', `${Math.atan2(z,x)}rad`);
        control.classList.toggle('aim-direction',active);
        this.actions.aim?.(active ? x / norm : 0, active ? z / norm : 0);
      }
    };
    const release = event => {
      if (captured === null || (event && event.pointerId !== captured)) return;
      captured = null;
      knob.style.transform = '';
      control.classList.remove('held','aim-direction');
      if (kind === 'move') this.actions.move?.(0,0);
      else {
        this.actions.aim?.(0,0);
        this.actions.fire?.(false);
      }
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
    this.showDialog('戰鬥暫停', '返回基地時，本場取得的金幣會帶回車庫。',
      button('繼續戰鬥','resume','rt-primary') + button('戰地指南','guide') + this.soundButton() + button('返回基地並結算','home'));
  }

  showGuide() {
    this.guideOpen = true;
    let content;
    if (this.guideTab === 'pickups') {
      content = `<div class="rt-guide-grid">${Object.entries(lootGuide).map(([id, info]) => {
        const pickup = PICKUPS[id] || info;
        return `<article class="rt-guide-card" style="--item:${weaponColor(pickup.color)}"><i class="rt-loot rt-loot-${id}" aria-hidden="true">${info.icon}</i><div><h3>${escapeHTML(pickup.name)}</h3><p>${info.desc}</p></div></article>`;
      }).join('')}</div>`;
    } else if (this.guideTab === 'ammo') {
      content = `<div class="rt-guide-grid">${Object.values(WEAPONS).map(weapon => `<article class="rt-guide-card" style="--item:${weaponColor(weapon.color)}"><i class="rt-guide-ammo" aria-hidden="true">${escapeHTML(weapon.icon)}</i><div><h3>${escapeHTML(weapon.name)} <small>${escapeHTML(weapon.trajectory)}</small></h3><p>${escapeHTML(weapon.desc)}</p></div></article>`).join('')}</div>`;
    } else {
      content = `<div class="rt-guide-controls"><section><h3>鍵盤與滑鼠</h3><p><kbd>WASD</kbd> 移動，滑鼠瞄準。長按左鍵或 <kbd>空白鍵</kbd> 連射，按 <kbd>Q</kbd>／<kbd>E</kbd> 換彈，<kbd>H</kbd> 使用急救包，<kbd>Esc</kbd> 暫停。</p></section><section><h3>觸控</h3><p>左搖桿移動，右搖桿瞄準與連射。點上方按鈕切到第三人稱後，可用手指拖曳戰場畫面轉動視角。</p></section></div>
        <h3 class="rt-guide-heading">切換視角 <kbd>V</kbd></h3><div class="rt-guide-variants">${Object.values(cameraModes).map(mode => `<article><i aria-hidden="true">${mode.icon}</i><div><h3>${mode.name}</h3><p>${mode.desc}</p></div></article>`).join('')}</div>
        <h3 class="rt-guide-heading">選擇交戰規則</h3><div class="rt-guide-variants">${Object.values(combatRules).map(rule => `<article><div><h3>${rule.name}</h3><p>${rule.desc}</p></div></article>`).join('')}</div>
        <h3 class="rt-guide-heading">無限巡遊</h3><p>沿島上道路自由探索，敵車會在不同位置出現，補給也會陸續刷新。沒有通關倒數，可從暫停選單返回基地，將本場金幣帶回車庫。</p>`;
    }
    this.showDialog('戰地指南', '', button('返回','close-guide'),
      `<nav class="rt-guide-tabs" aria-label="指南章節">${Object.entries(guideTabs).map(([id, label]) => `<button type="button" data-guide-tab="${id}" aria-pressed="${id === this.guideTab}">${label}</button>`).join('')}</nav><div class="rt-guide-body" tabindex="0" role="region" aria-label="${guideTabs[this.guideTab]}">${content}</div>`, 'rt-guide');
    this.overlay.querySelector('[data-guide-tab][aria-pressed="true"]')?.focus({preventScroll:true});
  }

  closeGuide() {
    if (!this.guideOpen) return;
    this.guideOpen = false;
    if (this.page === 'hud') {
      this.pause();
      this.overlay.querySelector('[data-action="guide"]')?.focus();
    } else {
      this.dismiss();
      this.guideTrigger?.focus();
    }
    this.guideTrigger = null;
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

  showDialog(title, copy, actions, extra='', className='') {
    this.hitDirectionAnimation?.cancel();
    this.screen.inert = true;
    this.overlay.hidden = false;
    this.cursor(0,0,false);
    this.overlay.innerHTML = `<section class="rt-dialog ${className}" role="dialog" aria-modal="true" aria-labelledby="rt-dialog-title"><h2 id="rt-dialog-title">${title}</h2>${copy ? `<p>${copy}</p>` : ''}${extra}<div class="rt-dialog-actions">${actions}</div></section>`;
    this.updateSound();
    this.overlay.querySelector('button')?.focus();
  }

  dismiss() {
    this.hitDirectionAnimation?.cancel();
    this.guideOpen = false;
    this.screen.inert = false;
    this.overlay.hidden = true;
    this.overlay.replaceChildren();
    this.cursor(0,0,false);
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
    if (this.cameraMode !== 'overhead') {
      this.crosshair.classList.toggle('loading', ready < 1);
      this.crosshair.style.setProperty('--rt-reload-angle', `${Math.round(ready * 360)}deg`);
    }
    const frameTime = Math.floor(world.time * 12);
    if (frameTime === this.lastRefresh && this.lastWeapon === p.weapon) return;
    this.lastRefresh = frameTime;
    this.set('alive',world.enemies.reduce((n,enemy) => n + Number(enemy.alive),0));
    this.set('kills', world.kills ?? 0);
    this.set('time',clock(world.time));
    this.drawRadar(world);
    this.set('hp',`${Math.ceil(Math.max(0,p.hp))}／${p.maxHP}`);
    this.health.querySelector('i').style.transform = `scaleX(${clamp(p.hp / p.maxHP,0,1)})`;
    this.health.setAttribute('aria-valuemax',String(p.maxHP));
    this.health.setAttribute('aria-valuenow',String(Math.ceil(Math.max(0,p.hp))));
    this.health.classList.toggle('critical',p.hp < p.maxHP * .28);
    this.set('shield',Math.ceil(p.shield || 0));
    this.set('armor',`${percent(Math.min(.66,(p.armor || 0) + (p.mods?.armor || 0) * PICKUP_VALUES.armor))}%`);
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
      this.crosshair.classList.toggle('lobbed', weapon.trajectory !== '直射');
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
    const point = (item,kind) => {
      const dx = item.x-x, dz = item.z-z, distance = Math.hypot(dx,dz);
      if (!Number.isFinite(distance) || (kind === 'pickup' && distance > 57)) return;
      const scale = Math.min(1.2,65/Math.max(1,distance));
      ctx.save();
      ctx.translate(80+dx*scale,80+dz*scale);
      if (kind === 'enemy') {
        ctx.fillStyle = '#ff8979';
        ctx.beginPath(); ctx.arc(0,0,distance>55?3.1:4.6,0,Math.PI*2); ctx.fill();
      } else if (kind === 'ally') {
        ctx.fillStyle = '#75e7e5';
        ctx.fillRect(-3.5,-3.5,7,7);
      } else {
        ctx.fillStyle = weaponColor(PICKUPS[item.kind]?.color ?? WEAPONS[item.weapon]?.color);
        ctx.rotate(Math.PI/4); ctx.fillRect(-2.5,-2.5,5,5);
      }
      ctx.restore();
    };
    for (const item of world.pickups || []) point(item,'pickup');
    for (const tank of world.tanks ?? world.enemies) {
      if (tank !== world.player && tank.alive) point(tank, world.rules === 'teams' && tank.team === world.player.team ? 'ally' : 'enemy');
    }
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

  showHitDirection(angleRadians, strength = 1) {
    if (this.page !== 'hud' || !this.overlay.hidden || !Number.isFinite(angleRadians) || !Number.isFinite(strength) || strength <= 0) return;
    this.hitDirectionAnimation?.cancel();
    this.hitDirection.style.rotate = `${angleRadians}rad`;
    const opacity = .48 + clamp(strength, 0, 1) * .52;
    const frames = this.reducedMotion.matches
      ? [{opacity}, {opacity}]
      : [{opacity}, {opacity, offset: .4}, {opacity: 0}];
    this.hitDirectionAnimation = this.hitDirection.animate(frames, {duration: 820, easing: 'ease-out'});
  }

  setCameraMode(mode) {
    if (!cameraModes[mode]) return;
    this.cameraMode = mode;
    const control = this.screen.querySelector('[data-action="camera"]');
    if (control) {
      control.querySelector('i').textContent = cameraModes[mode].icon;
      control.querySelector('span').textContent = cameraModes[mode].name;
      control.title = `目前為${cameraModes[mode].name}，點擊切換視角 (V)`;
      control.setAttribute('aria-label', control.title);
    }
    this.crosshair.classList.toggle('centered', mode !== 'overhead');
    this.cursor(0,0,false,mode!=='overhead');
  }

  cursor(x,y,visible,centerFallback=false) {
    this.crosshair.hidden = (!visible && !centerFallback) || this.page !== 'hud' || !this.overlay.hidden;
    this.crosshair.classList.toggle('projected', visible);
    if (!this.crosshair.hidden) this.crosshair.style.transform = visible ? `translate(${x}px,${y}px)` : '';
  }
}
