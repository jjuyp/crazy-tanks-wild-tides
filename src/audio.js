// Original placeholder synthesis, never labelled as ElevenLabs source audio.
export class Sound{
 constructor(){this.enabled=true;this.ctx=null;this.music=document.createElement('audio');this.music.loop=true;this.music.volume=.35;}
 unlock(){if(!this.ctx)this.ctx=new AudioContext();if(this.ctx.state==='suspended')this.ctx.resume();}
 play(type){if(!this.enabled||!this.ctx)return;const c=this.ctx,now=c.currentTime,len=type==='shot'?.22:type==='bounce'?.15:.8,buf=c.createBuffer(1,c.sampleRate*len,c.sampleRate),d=buf.getChannelData(0);let seed=723;for(let i=0;i<d.length;i++){seed=(seed*16807)%2147483647;d[i]=(seed/1073741824-1)*Math.exp(-i/(c.sampleRate*len*.22));}const source=c.createBufferSource(),gain=c.createGain(),filter=c.createBiquadFilter();source.buffer=buf;filter.type='lowpass';filter.frequency.value=type==='splash'?1800:type==='bounce'?3500:420;gain.gain.value=type==='shot'?.32:.45;source.connect(filter).connect(gain).connect(c.destination);source.start();const tone=c.createOscillator(),tg=c.createGain();tone.frequency.setValueAtTime(type==='bounce'?400:90,now);tone.frequency.exponentialRampToValueAtTime(35,now+len);tg.gain.setValueAtTime(.13,now);tg.gain.exponentialRampToValueAtTime(.001,now+len);tone.connect(tg).connect(c.destination);tone.start();tone.stop(now+len);}
 toggle(){this.enabled=!this.enabled;this.music.muted=!this.enabled;return this.enabled;}
}
