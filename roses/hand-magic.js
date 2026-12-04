const tips=[4,8,12,16,20];
const fingers=[[5,6,8],[9,10,12],[13,14,16],[17,18,20]];
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const gap=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const smooth=(value,target,speed,dt)=>target+(value-target)*Math.exp(-dt*speed);
const tau=2*Math.PI;
const degreesToRadians=Math.PI/180;
const sensitivityKey='christmas-rose-hand-sensitivity-v2';
const slideHistoryMs=480;
const slideCooldownMs=440;
const slideDistance=.112;
export const inspectionMotionMs=320;
export const defaultSensitivity=540;
export const maxSensitivity=720;
export const minSensitivity=0;

function inputDegrees(value) {
  return Number.isFinite(value)?clamp(value,minSensitivity,maxSensitivity):defaultSensitivity;
}

export function readSensitivity(storage) {
  try {
    const saved=JSON.parse(storage?.getItem(sensitivityKey)||'null');
    return {scene:inputDegrees(saved?.scene),album:inputDegrees(saved?.album)};
  } catch {
    return {scene:defaultSensitivity,album:defaultSensitivity};
  }
}

export function classifyHand(points) {
  if(!points||points.length<21||points.some(p=>!Number.isFinite(p?.x)||!Number.isFinite(p?.y))) return null;
  const wrist=points[0], palm=points[9];
  const scale=Math.max(gap(wrist,palm),gap(points[5],points[17])*.82);
  if(scale<.035) return null;
  const middle={x:(points[5].x+palm.x+points[13].x+points[17].x)*.25,
    y:(points[5].y+palm.y+points[13].y+points[17].y)*.25};
  let straight=0, folded=0;
  for(const [base,joint,tip] of fingers) {
    const a=points[base],b=points[joint],c=points[tip];
    const ax=b.x-a.x,ay=b.y-a.y,bx=c.x-b.x,by=c.y-b.y;
    const cosine=(ax*bx+ay*by)/Math.max(.00001,Math.hypot(ax,ay)*Math.hypot(bx,by));
    const reach=gap(wrist,c)-gap(wrist,b);
    if(cosine>.61&&reach>scale*.16) straight++;
    if(cosine<.32||reach<scale*.06) folded++;
  }
  const thumbGap=gap(points[4],points[8])/scale;
  const thumbSpread=gap(points[4],middle)/scale;
  let pose='neutral';
  if(folded>=3&&straight<=1) pose='fist';
  else if(thumbGap<.33&&straight>=1) pose='pinch';
  else if(straight===4&&thumbGap>.47&&thumbSpread>.44) pose='open';
  return {pose,x:clamp(1-middle.x,0,1),y:clamp(middle.y,0,1),
    tips:tips.map(i=>({x:clamp(1-points[i].x,0,1),y:clamp(points[i].y,0,1)}))};
}

export function createHandMagic(storage) {
  const state={tracking:false,controlled:false,pose:null,settled:true,amount:0,target:0,
    angle:0,angleTarget:0,album:0,albumTarget:0,albumLocked:false,albumRestoring:false,pinch:0,channel:'none',hand:null,cast:0,sensitivity:readSensitivity(storage)};
  let last=-Infinity,candidate=null,candidateAt=0,samples=0,anchor=null;
  const sliding=[];
  let slideEvidence=0,lastEvidence=-Infinity,changedLock=-Infinity;
  const subscribers=new Set(), lockSubscribers=new Set();
  let resumeAt=-Infinity,cameraHand=null,cameraTime=-Infinity;
  const emit=()=>{for(const fn of subscribers) fn(state.tracking?state.pose:null)};
  function resetSlide() {
    sliding.length=0;
    slideEvidence=0;
    lastEvidence=-Infinity;
  }
  function stopMovement() {
    anchor=null;
    resetSlide();
    state.channel='none';
    state.angleTarget=state.angle;
    state.albumTarget=state.album;
  }
  function lost() {
    if(state.albumLocked) { resetSlide(); return; }
    if(!state.tracking&&candidate===null) return;
    state.tracking=false;
    candidate=null;
    samples=0;
    stopMovement();
    emit();
  }
  function eligible(pose) {
    if(!state.settled||!state.tracking||state.pose!==pose||candidate!==pose) return 'none';
    if(pose==='fist'&&state.target===0) return 'scene';
    if(pose==='open'&&state.target===1) return 'album';
    return 'none';
  }
  function albumSlide(x,y,now) {
    if(now-changedLock<slideCooldownMs) return false;
    while(sliding.length&&now-sliding[0].time>slideHistoryMs) sliding.shift();
    const direction=state.albumLocked?1:-1;
    let vertical=false, deliberate=false;
    for(const origin of sliding) {
      const dy=(y-origin.y)*direction, dx=Math.abs(x-origin.x);
      if(dy<=1.55*dx+.013) continue;
      if(dy>.032) vertical=true;
      if(dy>=slideDistance&&now-origin.time>=95) deliberate=true;
    }
    sliding.push({x,y,time:now});
    if(deliberate) {
      slideEvidence=now-lastEvidence<180?slideEvidence+1:1;
      lastEvidence=now;
    } else slideEvidence=0;
    if(slideEvidence>=2) {
      const locked=!state.albumLocked;
      state.albumLocked=locked;
      changedLock=now;
      stopMovement();
      if(!locked) {
        candidate=null;
        samples=0;
        state.tracking=false;
        resumeAt=now+inspectionMotionMs+140;
      }
      for(const fn of lockSubscribers) fn(locked);
      if(!locked) emit();
      return true;
    }
    return vertical;
  }
  function accept(points,now=performance.now()) {
    const hand=classifyHand(points);
    cameraHand=hand;
    cameraTime=now;
    if(state.albumLocked) {
      if(now-last>380) resetSlide();
      last=now;
      if(hand?.pose==='open') albumSlide(hand.x,hand.y,now);
      else resetSlide();
      return;
    }
    if(state.albumRestoring||now<resumeAt) return;
    if(now-last>380) lost();
    if(!hand||hand.pose==='neutral') { lost(); return; }
    const {pose,x,y}=hand;
    last=now;
    state.hand=hand;
    if(candidate!==pose) {
      candidate=pose;
      candidateAt=now;
      samples=0;
      stopMovement();
    }
    samples++;
    if(samples<3||now-candidateAt<115) return;
    if(!state.tracking||state.pose!==pose) {
      state.tracking=true;
      state.pose=pose;
      if(pose==='open'||pose==='fist') {
        state.controlled=true;
        state.target=pose==='open'?1:0;
        state.settled=Math.abs(state.target-state.amount)<.014;
      } else {
        state.pinch++;
      }
      emit();
    }
    const channel=eligible(pose);
    if(channel==='none') return;
    const vertical=channel==='album'&&albumSlide(x,y,now);
    if(state.albumLocked) return;
    if(anchor===null||state.channel!==channel||vertical) {
      anchor=x;
      state.channel=channel;
      return;
    }
    const movement=x-anchor;
    if(Math.abs(movement)<.011 && x>0 && x<1) return;
    anchor=x;
    const radians=movement*state.sensitivity[channel]*degreesToRadians;
    if(channel==='scene') state.angleTarget+=radians;
    else state.albumTarget+=radians;
  }
  function frame(dt,now=performance.now()) {
    if(state.albumLocked) return state;
    if(now-last>380) lost();
    dt=clamp(dt,0,.10);
    state.amount=smooth(state.amount,state.target,state.target===1?4:2.5,dt);
    state.settled=Math.abs(state.target-state.amount)<.014;
    if(state.settled) state.amount=state.target;
    const casting=state.controlled&&!state.settled;
    state.cast=smooth(state.cast,casting?1:0,casting?10:4.2,dt);
    if(state.cast<.001) state.cast=0;
    state.angle=smooth(state.angle,state.angleTarget,13,dt);
    state.album=smooth(state.album,state.albumTarget,12,dt);
    if(Math.abs(state.angle-state.angleTarget)<.0004) state.angle=state.angleTarget;
    if(Math.abs(state.album-state.albumTarget)<.001) state.album=state.albumTarget;
    return state;
  }
  function manual(assembled) {
    if(state.albumLocked||state.albumRestoring) return;
    lost();
    if(typeof assembled==='boolean') state.amount=state.target=assembled?0:1;
    state.controlled=false;
  }
  function setSensitivity(channel,degrees) {
    if(channel!=='scene'&&channel!=='album') return;
    state.sensitivity[channel]=inputDegrees(degrees);
    try {storage?.setItem(sensitivityKey,JSON.stringify(state.sensitivity));} catch {}
  }
  function subscribe(fn) {
    subscribers.add(fn);
    return ()=>subscribers.delete(fn);
  }
  function cameraFeedback(now=performance.now()) {
    if(!state.albumLocked&&!state.albumRestoring) return state;
    const hand=now-cameraTime<=380?cameraHand:null;
    // Preview-only coordinates never feed the held scene.
    return {tracking:!!hand,pose:hand?.pose,hand,cast:state.cast};
  }
  function subscribeLock(fn) {
    lockSubscribers.add(fn);
    return ()=>lockSubscribers.delete(fn);
  }
  return {state,accept,lost,frame,manual,subscribe,subscribeLock,setSensitivity,cameraFeedback};
}

let browserStorage;
try { if(typeof window!=='undefined') browserStorage=window.localStorage; } catch {}
export const handMagic=createHandMagic(browserStorage);
export const wrap=(n,count)=>((n%count)+count)%count;
export const ringOffset=(n,count)=>wrap(n+count*.5,count)-count*.5;
export function photoAngle(index,count,phase=0) {
  return ringOffset(index/count*tau+phase,tau);
}
export function focusedPhoto(count,phase) {
  return wrap(Math.round(-phase/tau*count),count);
}
export {tau};
