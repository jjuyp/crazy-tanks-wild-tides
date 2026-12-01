export const LEVELS = {
  easy: {name:'珊瑚補給港',subtitle:'開放沙灘 × 補給倉庫',enemies:4,accent:'#f0cb8e',reward:90,size:58,health:42,rate:2.2,speed:8},
  normal: {name:'黑潮煉製場',subtitle:'油罐陣地 × 交錯狹道',enemies:7,accent:'#ff976c',reward:160,size:63,health:58,rate:1.75,speed:10},
  hard: {name:'雷霧發電站',subtitle:'能源塔 × 脈衝危險區',enemies:10,accent:'#b5a6ff',reward:260,size:66,health:73,rate:1.37,speed:12},
  custom: {name:'外海自由戰場',subtitle:'獨立地圖 × 自訂 AI 數量',enemies:6,accent:'#75dbce',reward:100,size:66,health:56,rate:1.9,speed:10},
};

const ammo = (name,icon,color,desc,trajectory,price,speed,damage,cooldown,radius,style) =>
  ({name,icon,color,desc,trajectory,price,speed,damage,cooldown,radius,style});

export const WEAPONS = {
  shell: ammo('普通砲彈','✚',0xffda92,'無限彈藥｜直射、小範圍爆炸','直射',0,99,26,.57,2.7,'burst'),
  fire: ammo('火焰彈','♨',0xff6633,'拋射並留下灼燒火區','拋射',38,49,19,.75,8,'fire'),
  ice: ammo('冰凍彈','❄',0x8aeaff,'直射冰爆，讓敵車降速','直射',35,79,23,.65,6,'ice'),
  thunder: ammo('雷擊彈','ϟ',0xc897ff,'命中後電弧連鎖至附近敵車','直射',53,118,37,.77,5,'bolt'),
  void: ammo('空間裂隙','◈',0xa164ff,'拋出裂隙，吸近附近敵車','拋射',54,51,34,.9,12,'void'),
  time: ammo('時停彈','◷',0xf7d573,'展開時間場，延緩移動與裝填','拋射',44,48,18,.81,10,'time'),
  vine: ammo('荊棘彈','♧',0x83e997,'拋射根鬚，短暫定住敵車','拋射',40,47,26,.77,8,'vine'),
  acid: ammo('腐蝕彈','✜',0xc5f66b,'形成酸池，使敵車持續掉血','拋射',36,49,15,.71,8,'acid'),
  plasma: ammo('電漿貫穿','⊳',0x66f1ee,'高速直射，貫穿多輛敵車','直射',56,150,36,.7,1.5,'plasma'),
  ricochet: ammo('反彈彈','↝',0xffa647,'撞壁折返，最多反彈兩次','直射',31,91,28,.52,2.4,'ricochet'),
  cluster: ammo('集束彈','⁙',0xff8995,'拋射後分出五顆子彈','拋射',49,52,14,.91,3.8,'cluster'),
  meteor: ammo('隕星彈','✸',0xff8445,'高弧落點有警示，重擊大範圍','高拋',68,43,66,1.18,11,'meteor'),
  shockwave: ammo('震波彈','≋',0x57bffa,'衝擊波擊退附近的敵車','直射',46,84,31,.71,10,'wave'),
  drain: ammo('汲取彈','✦',0xf665af,'命中傷害的一部分回補生命','直射',46,84,30,.72,3,'drain'),
  prism: ammo('稜鏡散射','△',0xffe08e,'同時發射三道折射光束','直射',42,110,17,.69,2.5,'prism'),
};

export const UPGRADES = {
  power:{name:'火力',desc:'每級傷害 +12%'},
  armor:{name:'防禦',desc:'每級減傷 +5%，上限 40%'},
  health:{name:'耐久',desc:'每級生命上限 +16'},
  speed:{name:'引擎',desc:'每級移動速度 +8%'},
};
export const MAX_UPGRADE = 8;
export const upgradeCost = level => 65 + level * 45;
export const ITEMS = {medkit:{name:'急救包',price:38,qty:1,desc:'戰鬥中使用，回復 45 點生命'}};
for (const [id,weapon] of Object.entries(WEAPONS)) {
  if (id !== 'shell') ITEMS[id] = {...weapon,qty:id === 'meteor' ? 3 : 5};
}

export const ARENAS = {
  easy:{start:[-34,31],cover:[[-21,-13,6],[15,-19,5],[28,15,5],[-35,2,4],[6,29,3]],theme:'coral'},
  normal:{start:[-37,38],cover:[[-20,-20,7],[3,-21,6],[26,-12,6],[-16,7,5],[10,1,6],[34,17,7],[-22,33,4]],theme:'refinery'},
  hard:{start:[-42,37],cover:[[-27,-15,7],[16,-30,5],[32,-10,6],[-14,10,6],[12,10,8],[27,35,5],[-37,12,3]],theme:'storm'},
  custom:{start:[-36,35],cover:[[-34,-21,6],[0,-29,6],[31,-16,6],[-8,-1,7],[-26,21,5],[26,23,6],[1,38,4]],theme:'atoll'},
};
