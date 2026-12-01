import { WEAPONS } from './realtime-data.js';

export class CombatAudio {
  constructor(){this.enabled=true;this.ctx=null;this.noise=null;this.last=new Map();}
  unlock(){
    if(!this.ctx) {
      const AudioContext=window.AudioContext||window.webkitAudioContext;
      if(!AudioContext)return;
      const c=this.ctx=new AudioContext();
      this.output=c.createGain();this.output.gain.value=this.enabled?.73:0;this.output.connect(c.destination);
      this.noise=c.createBuffer(1,c.sampleRate,c.sampleRate);
      const data=this.noise.getChannelData(0);
      let seed=947;
      for(let i=0;i<data.length;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;data[i]=seed/2147483648-1;}
    }
    if(this.ctx.state==='suspended')void this.ctx.resume().catch(()=>{});
  }
  toggle(){
    this.enabled=!this.enabled;this.unlock();
    if(this.ctx)this.output.gain.setTargetAtTime(this.enabled?.73:0,this.ctx.currentTime,.035);
    return this.enabled;
  }
  tone(f0,f1,end,level,type='sine',delay=0) {
    const c=this.ctx,t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain();
    o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+end);
    g.gain.setValueAtTime(.001,t);g.gain.linearRampToValueAtTime(level,t+.012);
    g.gain.exponentialRampToValueAtTime(.001,t+end);
    o.connect(g).connect(this.output);o.start(t);o.stop(t+end+.03);
  }
  burst(freq,end,level){
    const c=this.ctx,t=c.currentTime,o=c.createBufferSource(),g=c.createGain(),shape=c.createBiquadFilter();
    o.buffer=this.noise;shape.type='lowpass';shape.frequency.setValueAtTime(freq,t);shape.frequency.exponentialRampToValueAtTime(80,t+end);
    g.gain.setValueAtTime(level,t);g.gain.exponentialRampToValueAtTime(.001,t+end);
    o.connect(shape).connect(g).connect(this.output);o.start(t);o.stop(t+end+.03);
  }
  play(event,player){
    if(!this.enabled||this.ctx?.state!=='running')return;
    const {type,weapon}=event,t=this.ctx.currentTime;
    const gain=event.owner===0||event.target===0||type==='pickup'?1:Math.max(.05,.8-Math.hypot(event.x-player.x,event.z-player.z)/100);
    const k=type+'/'+(event.owner===0||event.target===0?'near':'field');
    if(t-(this.last.get(k)??-1)<.065)return;
    this.last.set(k,t);
    const style=WEAPONS[weapon]?.style;
    if(type==='shot'){this.burst(style==='bolt'?1900:800,.19,.21*gain);this.tone(style==='plasma'?610:125,style==='plasma'?200:47,.19,.18*gain,'triangle');}
    if(type==='impact'||type==='destroy'){const strong=type==='destroy'||style==='meteor';this.burst(strong?1100:680,strong?.55:.24,.29*gain);this.tone(strong?102:71,30,.26,.17*gain);}
    if(type==='hit'){this.tone(event.absorbed>.2?470:130,61,.14,.15*gain,'triangle');}
    if(type==='pickup'){this.tone(480,730,.13,.115,'triangle');this.tone(740,1130,.2,.088,'sine',.105);}
    if(type==='arc'||type==='warning'){this.tone(type==='arc'?420:150,type==='arc'?75:220,.2,.125*gain,'triangle');}
  }
}
