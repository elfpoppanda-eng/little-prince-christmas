const TAU=2*Math.PI;
const ease=(v,t,s,dt)=>t+(v-t)*Math.exp(-dt*s);

export function createSparkTrails(canvas,context,quiet,options={}) {
  const emitters=Array.from({length:5},()=>({x:0,y:0,path:[],warm:false}));
  const quality=options.quality??1;
  const capacity=quality<1?54:quiet?92:158;
  const sparks=Array.from({length:capacity},()=>({life:0}));
  let index=0, width=0, height=0, spread=1, alpha=0, elapsed=0, spawnTime=0;
  const sprite=document.createElement('canvas');
  sprite.width=sprite.height=28;
  const spriteContext=sprite.getContext('2d');
  const glow=spriteContext.createRadialGradient(14,14,0,14,14,14);
  for(const [at,color] of [[0,'#fff1c9'],[.16,'#ffda82cc'],[.38,'#ffb55745'],[1,'#ffab4200']]) glow.addColorStop(at,color);
  spriteContext.fillStyle=glow;
  spriteContext.fillRect(0,0,28,28);
  function measure() {
    width=canvas.clientWidth;
    height=canvas.clientHeight;
    const scale=Math.min(window.devicePixelRatio||1,1.35);
    canvas.width=Math.round(width*scale);
    canvas.height=Math.round(height*scale);
    context.setTransform(scale,0,0,scale,0,0);
  }
  function spawn(x,y,vx,vy,weight,cast) {
    const spark=sparks[index++%capacity];
    const angle=Math.random()*TAU, speed=(8+Math.random()*(27+25*cast))*quality;
    const size=(Math.random()<.10?2.40:1+Math.random()*1.20)*(1+.48*cast);
    Object.assign(spark,{x,y,vx:Math.cos(angle)*speed-vx*.12,vy:Math.sin(angle)*speed-vy*.12,
      life:.21+Math.random()*(.20+.18*cast),total:0,size,weight,cast});
    spark.total=spark.life;
  }
  function draw(state,dt) {
    const lit=state.tracking&&state.hand&&(state.pose==='open'||state.pose==='fist');
    if(canvas.hidden&&!lit) return;
    if(canvas.hidden) canvas.hidden=false;
    if(canvas.clientWidth!==width||canvas.clientHeight!==height) measure();
    if(!width||!height) return;
    const video=options.fit?.(width,height);
    if(options.fit&&!video) return;
    elapsed+=dt;
    alpha=ease(alpha,lit?1:0,lit?12:6,dt);
    if(alpha<.008&&!lit) {
      if(!canvas.hidden) context.clearRect(0,0,width,height);
      canvas.hidden=true;
      emitters.forEach(e=>{e.warm=false;e.path.length=0;});
      sparks.forEach(p=>p.life=0);
      return;
    }
    canvas.hidden=false;
    context.clearRect(0,0,width,height);
    context.globalCompositeOperation='lighter';
    if(video) {
      context.save();
      context.beginPath();
      context.rect(video.x,video.y,video.width,video.height);
      context.clip();
    }
    const cast=state.cast??0;
    const trailAge=.25+.15*cast;
    spread=ease(spread,state.pose==='fist'?0:1,8.5,dt);
    spawnTime+=dt;
    const interval=.083-.057*cast;
    const shoot=spawnTime>=interval;
    if(shoot) spawnTime%=interval;
    if(lit) for(const [i,e] of emitters.entries()) {
      const tip=state.hand.tips[i], wrist=options.convergeAtTip?state.hand.tips[2]:state.hand;
      const tx=(video?.x??0)+(wrist.x+(tip.x-wrist.x)*spread)*(video?.width??width);
      const ty=(video?.y??0)+(wrist.y+(tip.y-wrist.y)*spread)*(video?.height??height);
      if(!e.warm){e.x=tx;e.y=ty;e.warm=true;}
      const x=e.x,y=e.y;
      e.x=ease(x,tx,options.follow??23,dt);
      e.y=ease(y,ty,options.follow??23,dt);
      if(shoot) {
        e.path.push({x:e.x,y:e.y,birth:elapsed});
        if(i===2||spread>.10) {
          const vx=(e.x-x)/Math.max(.016,dt), vy=(e.y-y)/Math.max(.016,dt);
          const weight=i===2?1:spread;
          spawn(e.x,e.y,vx,vy,weight,cast);
          if(Math.random()<cast*.42) spawn(e.x,e.y,vx,vy,weight*.76,cast);
        }
      }
    }
    for(const [i,e] of emitters.entries()) {
      while(e.path.length&&elapsed-e.path[0].birth>.40) e.path.shift();
      const weight=i===2?1:spread;
      if(weight<.05) continue;
      for(let j=1;j<e.path.length;j++) {
        const cur=e.path[j],prev=e.path[j-1];
        const strength=Math.max(0,1-(elapsed-cur.birth)/trailAge)**2*alpha*weight;
        context.globalAlpha=strength*(.32+.30*cast);
        context.strokeStyle='#ffd88c';
        context.lineWidth=(.58+strength*(.80+cast*1.20))*quality;
        context.lineCap='round';
        context.beginPath();context.moveTo(prev.x,prev.y);context.lineTo(cur.x,cur.y);context.stroke();
      }
      if(lit){
        const size=(i===2&&spread<.2?20:15)*(1+.34*cast)*quality;
        context.globalAlpha=alpha*weight*(.54+.27*cast);
        context.drawImage(sprite,e.x-size*.5,e.y-size*.5,size,size);
      }
    }
    for(const p of sparks) if(p.life>0) {
      p.life-=dt;
      p.x+=p.vx*dt;
      p.y+=p.vy*dt;
      p.vy+=35*dt*quality;
      const intensity=Math.max(0,p.life/p.total);
      const size=p.size*(2+1.8*intensity)*quality;
      const twinkle=.72+(.18+.10*p.cast)*Math.sin(p.x*.51+elapsed*(48+16*p.cast));
      context.globalAlpha=intensity*p.weight*alpha*(.66+.31*p.cast)*twinkle;
      context.drawImage(sprite,p.x-size*.5,p.y-size*.5,size,size);
    }
    context.globalAlpha=1;
    context.globalCompositeOperation='source-over';
    if(video) context.restore();
  }
  measure();
  return draw;
}
