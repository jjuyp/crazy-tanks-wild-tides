import { WEAPONS } from './realtime-data.js';

const SHOT_VOICES = {
  fire:[170,49,1050,'triangle'], ice:[950,435,2800,'sine'],
  bolt:[510,86,3800,'square'], plasma:[610,200,1400,'triangle'],
  void:[266,31,880,'sine'], time:[850,280,530,'sine'],
  vine:[245,140,500,'triangle'], meteor:[54,28,950,'triangle'],
  wave:[310,70,1100,'sine'], prism:[720,470,2230,'triangle'],
  acid:[190,310,2180,'sine'], ricochet:[1160,505,1290,'triangle'],
  cluster:[268,115,1920,'triangle'], drain:[198,72,610,'sine'],
  burst:[134,46,1380,'triangle'],
};
const PICKUP_VOICES = {
  coin:[680,1160],repair:[420,640],shield:[340,860],armor:[210,485],speed:[440,940],power:[310,720],ammo:[590,820],
};

export class CombatAudio {
  constructor(){this.enabled=true;this.ctx=null;this.noise=null;this.last=new Map();}
  unlock(){
    if(!this.ctx) {
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)return;
      const c=this.ctx=new AudioContext();
      this.output=c.createGain();
      this.output.gain.value=this.enabled?.68:0;
      const limiter=c.createDynamicsCompressor();
      limiter.threshold.value=-16;
      limiter.ratio.value=7;
      this.analyser=c.createAnalyser();
      this.analyser.fftSize=512;
      this.samples=new Float32Array(this.analyser.fftSize);
      this.output.connect(limiter).connect(this.analyser).connect(c.destination);
      this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate);
      const data=this.noise.getChannelData(0);
      let seed=947;
      for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
      this.makeAmbience();
    }
    if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{});
  }
  toggle(){
    this.enabled=!this.enabled;this.unlock();
    if(this.ctx)this.output.gain.setTargetAtTime(this.enabled?.68:0,this.ctx.currentTime,.035);
    return this.enabled;
  }
  makeAmbience(){
    const c=this.ctx;
    this.engine=c.createOscillator();
    this.engine.type='sawtooth';
    this.engine.frequency.value=37;
    this.engineShape=c.createBiquadFilter();
    this.engineShape.frequency.value=115;
    this.engineGain=c.createGain();
    this.engineGain.gain.value=0;
    this.engine.connect(this.engineShape).connect(this.engineGain).connect(this.output);
    this.engine.start();
    const waves=c.createBufferSource();
    waves.buffer=this.noise;
    waves.loop=true;
    const shore=c.createBiquadFilter();
    shore.type='bandpass';
    shore.frequency.value=510;
    shore.Q.value=.6;
    this.shoreGain=c.createGain();
    this.shoreGain.gain.value=0;
    waves.connect(shore).connect(this.shoreGain).connect(this.output);
    waves.start();
  }
  update(player, playing){
    if(this.ctx?.state!=='running')return;
    const t=this.ctx.currentTime;
    if(this.nextMix>t)return;
    this.nextMix=t+.05;
    const speed=Math.min(1,Math.hypot(player.vx,player.vz)/13);
    const surf=.5+.5*Math.sin(t*.7);
    const coast=Math.min(1,Math.hypot(player.x,player.z)/70);
    this.engine.frequency.setTargetAtTime(35+speed*27,t,.12);
    this.engineShape.frequency.setTargetAtTime(78+speed*103,t,.14);
    this.engineGain.gain.setTargetAtTime(playing?.035+speed*.065:0,t,.12);
    this.shoreGain.gain.setTargetAtTime(playing?(.045+.11*coast)*(.5+.5*surf):0,t,.3);
  }
  inspect(){
    if(!this.analyser)return {state:'locked',rms:0};
    this.analyser.getFloatTimeDomainData(this.samples);
    const rms=Math.sqrt(this.samples.reduce((sum,value)=>sum+value*value,0)/this.samples.length);
    return {state:this.ctx.state,enabled:this.enabled,rms};
  }
  connect(source, pan){
    if(pan&&this.ctx.createStereoPanner){
      const stereo=this.ctx.createStereoPanner();
      stereo.pan.value=pan;
      source.connect(stereo).connect(this.output);
    }else source.connect(this.output);
  }
  tone(f0,f1,end,level,type='sine',delay=0,pan=0) {
    const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+end);
    g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(level,t+.012);
    g.gain.exponentialRampToValueAtTime(.001,t+end);
    o.connect(g);this.connect(g,pan);o.start(t);o.stop(t+end+.03);
  }
  burst(freq,end,level,pan=0){
    const c=this.ctx,t=c.currentTime,o=c.createBufferSource(),g=c.createGain(),shape=c.createBiquadFilter();
    o.buffer=this.noise;shape.type='lowpass';shape.frequency.setValueAtTime(freq,t);shape.frequency.exponentialRampToValueAtTime(80,t+end);
    g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.001,t+end);
    o.connect(shape).connect(g);this.connect(g,pan);o.start(t);o.stop(t+end+.03);
  }
  cue(name){
    if(!this.enabled||this.ctx?.state!=='running')return;
    if(name==='equip'){
      this.burst(1720,.07,.07);
      this.tone(260,180,.09,.06,'triangle',.04);
    }
    if(name==='victory'){
      for(const [index,hz] of [261,329,392,523].entries())this.tone(hz,hz,.28,.06,'triangle',index*.11);
    }
    if(name==='defeat'){
      this.burst(540,.54,.11);
      this.tone(146,48,.66,.13,'triangle');
    }
  }
  play(event,player){
    if(!this.enabled||this.ctx?.state!=='running')return;
    const {type,weapon}=event,t=this.ctx.currentTime;
    const gain=event.owner===0||event.target===0||type==='pickup'?1:Math.max(.05,.8-Math.hypot(event.x-player.x,event.z-player.z)/100);
    const k=type+'/'+(event.owner===0||event.target===0?'near':'field');
    if(t-(this.last.get(k)??-1)<.065)return;
    this.last.set(k,t);
    const style=WEAPONS[weapon]?.style;
    const side=(event.x-player.x)*-Math.sin(player.yaw)+(event.z-player.z)*Math.cos(player.yaw);
    const pan=Number.isFinite(side) ? Math.max(-.7,Math.min(.7,side/25))*Number(event.owner!==0&&event.target!==0) : 0;
    if(type==='shot'){
      const [attack,tail,texture,wave]=SHOT_VOICES[style]??SHOT_VOICES.burst;
      this.burst(texture,.13,.24*gain,pan);
      this.tone(attack,tail,.22,.16*gain,wave,0,pan);
    }
    if(type==='impact'||type==='destroy'){
      const strong=type==='destroy'||style==='meteor';
      if(!strong&&['ice','prism','ricochet','plasma'].includes(style)){
        const [pitch,tail,texture]=SHOT_VOICES[style];
        this.burst(texture*1.3,.15,.12*gain,pan);
        this.tone(pitch*1.35,tail,.21,.12*gain,'triangle',0,pan);
        this.tone(pitch*1.62,pitch*.65,.18,.08*gain,'sine',.07,pan);
      }else{
        this.burst(strong?1580:850,strong?.55:.23,.25*gain,pan);
        this.tone(strong?83:67,29,strong?.44:.21,.2*gain,'sine',0,pan);
      }
    }
    if(type==='hit'){
      const shield=event.absorbed>.2;
      this.tone(shield?680:162,shield?380:65,.15,.12*gain,'triangle',0,pan);
      if(shield)this.tone(990,520,.22,.075*gain,'sine',.045,pan);
    }
    if(type==='pickup'){
      const [a,b]=PICKUP_VOICES[event.kind]??PICKUP_VOICES.ammo;
      this.tone(a,a*1.23,.12,.105,'triangle');
      this.tone(b,b*1.17,.23,.08,'sine',.083);
    }
    if(type==='warning'||type==='arc'||type==='spawn'){
      this.tone(type==='arc'?440:168,type==='arc'?67:315,.25,.105*gain,'triangle',0,pan);
      if(type==='spawn')this.burst(1180,.34,.16*gain,pan);
    }
  }
}
