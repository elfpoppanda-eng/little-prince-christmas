import {createGarden} from './scene.js?v=tree-preview';
import {createAlbum} from './album.js';
import {createCamera} from './camera.js';
import {createSelfiePreview} from './selfie.js';
import media from './sharing-media.js';
import {classifyHand,handMagic,inspectionMotionMs,tau} from './roses/hand-magic.js';
import {createSparkTrails} from './roses/spark-trails.js';

const $=id=>document.getElementById(id);
const params=new URLSearchParams(location.search);
const compact=innerWidth<740||params.has('lite');
const state=handMagic.state;
const entry=$('entry'),controls=$('controls'),cameraBox=$('camera-box');
const particleInput=$('tree-particles');
const particleKey='christmas-day-tree-particles';
particleInput.value=readParticleCount();
let garden;
let noticeTimer;
try { garden=createGarden($('garden'),compact,particleInput.valueAsNumber); }
catch {
  showNotice('此浏览器无法使用三维渲染。可以用支持 WebGL 2 的浏览器打开。',true);
}
if(garden) initialize();

function readParticleCount() {
  try {
    const saved=Number(localStorage.getItem(particleKey)??localStorage.getItem('little-prince-tree-particles'));
    if(Number.isInteger(saved)&&saved>=Number(particleInput.min)&&saved<=Number(particleInput.max)) return saved;
  } catch { /* Use the device preset if storage is unavailable. */ }
  return compact?9000:12000;
}

function showNotice(message,persistent=false) {
  clearTimeout(noticeTimer);
  $('notice').textContent=message;$('notice').hidden=false;
  if(!persistent) noticeTimer=setTimeout(()=>{$('notice').hidden=true;},4500);
}

function initialize() {
  const album=createAlbum(garden.album,garden.camera);
  const sparkLayer=$('sparks'),cameraCanvas=$('camera-sparks');
  const drawSparks=createSparkTrails(sparkLayer,sparkLayer.getContext('2d'),compact);
  const cameraSparks=createSparkTrails(cameraCanvas,cameraCanvas.getContext('2d'),true,{quality:.66,convergeAtTip:true});
  const camera=createCamera($('video'),acceptPoints,()=>cameraError('手势引擎暂时不可用，可以继续用鼠标或触屏操作。'));
  const testMode=params.has('gesture-test');
  const selfie=createSelfiePreview($('video'),$('selfie-video'),$('selfie-hat'),cameraBox,{compact,testMode});
  let arrived=false,start=null,progress=0,direction=1,anchor=null,pointer=null,lastFrame=0,cameraBusy=false;
  let lock=null,lastPinch=0;
  let demo=null;

  const photoDialog=$('preferences');
  album.load().then(syncPhotoButton).catch(error=>console.warn('Local album unavailable',error));

  function begin(sign=1) {
    if(start!==null||arrived)return;
    direction=sign;
    start=performance.now();
  }
  function arrive() {
    arrived=true;
    entry.hidden=true;
    controls.hidden=false;
    anchor=null;
  }
  function acceptPoints(points) {
    if(testMode) cameraBox.dataset.handFrames=String(Number(cameraBox.dataset.handFrames||0)+1);
    if(demo) return;
    if(arrived) {
      if(photoDialog.open){handMagic.lost();return;}
      if(points) handMagic.accept(points);
      else handMagic.lost();
      return;
    }
    const hand=classifyHand(points);
    if(hand?.pose!=='open'){anchor=null;return;}
    const now=performance.now();
    if(!anchor||now-anchor.time>650)anchor={x:hand.x,y:hand.y,time:now};
    const dx=hand.x-anchor.x,dy=hand.y-anchor.y;
    if(Math.abs(dx)>.075&&Math.abs(dx)>Math.abs(dy)*1.25) begin(Math.sign(dx));
  }

  function cameraError(message) {
    cameraBox.hidden=true;
    $('camera-toggle').textContent='开启手势';
    showNotice(message);
  }
  async function toggleCamera() {
    if(cameraBusy) return;
    if(camera.active) {
      camera.stop(); handMagic.lost(); cameraBox.hidden=true;
      $('camera-toggle').textContent='开启手势';
      return;
    }
    if(!navigator.mediaDevices?.getUserMedia){
      cameraError('摄像头需要在 HTTPS 网页上使用。现在可以用鼠标或触屏操作。');
      return;
    }
    cameraBusy=true;
    try{
      if(await camera.start()){
        cameraBox.hidden=false;
        $('camera-toggle').textContent='关闭手势';
        if(!arrived)showNotice('张开手掌，向左或向右挥动一次');
      }
    }catch{
      cameraError('摄像头未开启。可检查浏览器权限，或使用鼠标和触屏。');
    }finally{cameraBusy=false;}
  }
  $('camera-entry').onclick=toggleCamera;
  $('camera-toggle').onclick=toggleCamera;
  $('skip').onclick=()=>{progress=1;arrive();};
  entry.onpointerdown=event=>{
    if(event.target.closest('button'))return;
    anchor={x:event.clientX,y:event.clientY};
    entry.setPointerCapture(event.pointerId);
  };
  entry.onpointermove=event=>{
    if(!anchor||!entry.hasPointerCapture(event.pointerId))return;
    const dx=event.clientX-anchor.x,dy=event.clientY-anchor.y;
    if(Math.abs(dx)>28&&Math.abs(dx)>Math.abs(dy)*1.25)begin(Math.sign(dx));
  };
  entry.onlostpointercapture=()=>{anchor=null;};
  function canInteract() { return arrived&&!state.albumLocked&&!state.albumRestoring&&!photoDialog.open; }

  function shiftPhoto(step) {
    if(canInteract()&&state.amount>.8)state.albumTarget-=step*tau/album.count;
  }
  $('previous').onclick=()=>shiftPhoto(-1);
  $('next').onclick=()=>shiftPhoto(1);
  $('mode').onclick=()=>{
    if(!canInteract())return;
    const expanded=state.target===1;
    const amount=state.amount;
    handMagic.manual(expanded);
    state.amount=amount;
    state.settled=false;
  };
  $('garden').onpointerdown=event=>{
    if(!canInteract())return;
    pointer={id:event.pointerId,x:event.clientX};
    $('garden').setPointerCapture(event.pointerId);
  };
  $('garden').onpointermove=event=>{
    if(!canInteract()||pointer?.id!==event.pointerId)return;
    const dx=(event.clientX-pointer.x)/innerWidth;
    pointer.x=event.clientX;
    if(state.amount>.85)state.albumTarget+=dx*5.5;
    else if(state.amount<.1)state.angleTarget+=dx*5.5;
  };
  $('garden').onlostpointercapture=()=>{pointer=null;};
  $('garden').onwheel=event=>{
    if(!canInteract())return;
    event.preventDefault();
    garden.zoomBy(event.deltaY);
  };

  function syncPhotoButton(){ $('clear-photos').hidden=!album.isCustom;}
  $('settings').onclick=()=>{if(canInteract())photoDialog.showModal();};
  for(const [id, setter] of [['particle-color',garden.setParticleColor],['ornament-color',garden.setOrnamentColor]]) {
    const input=$(id), key='christmas-day-'+id;
    try {
      const color=localStorage.getItem(key);
      if(/^#[0-9a-f]{6}$/i.test(color||'')) input.value=color;
    } catch {}
    setter(input.value);
    input.oninput=()=>{
      setter(input.value);
      try { localStorage.setItem(key,input.value); } catch {}
    };
  }
  const particleValue=$('particle-value');
  function updateParticleValue() {
    particleValue.value=particleInput.valueAsNumber.toLocaleString('en-US');
  }
  updateParticleValue();
  particleInput.oninput=()=>{
    const count=particleInput.valueAsNumber;
    garden.setParticleCount(count);
    updateParticleValue();
    try { localStorage.setItem(particleKey,String(count)); } catch { /* Live adjustment still works. */ }
  };
  for(const channel of ['scene','album']){
    const input=$(channel+'-gain'),output=$(channel+'-value');
    input.value=state.sensitivity[channel];output.value=input.value+'°';
    input.oninput=()=>{handMagic.setSensitivity(channel,Number(input.value));output.value=input.value+'°';};
  }
  $('photos').onchange=async event=>{
    const input=event.currentTarget;
    try {
      const count=await album.add([...input.files]);
      showNotice(count?'已添加 '+count+' 张照片':'无法读取选中的照片');
      syncPhotoButton();
    } catch {showNotice('浏览器存储空间不足，照片未保存。');}
    input.value='';
  };
  $('clear-photos').onclick=async()=>{
    if(!confirm('清空这个浏览器中上传到本网站的照片？原始文件仍保存在你的设备上。')) return;
    try {await album.clear();syncPhotoButton();}
    catch {showNotice('浏览器相册清空失败');}
  };

  const audio=$('soundtrack');
  audio.loop=true;
  let audioURL,fadeFrame=0;
  audio.onplay=()=>{
    $('music-play').textContent='暂停';
    const start=performance.now();
    function fade(now){
      const amount=Math.max(0,Math.min(1,(now-start)/1500));
      audio.volume=Number($('volume').value)*amount;
      if(amount<1&&!audio.paused) fadeFrame=requestAnimationFrame(fade);
    }
    audio.volume=0;
    cancelAnimationFrame(fadeFrame);
    fadeFrame=requestAnimationFrame(fade);
  };
  audio.onpause=()=>{
    cancelAnimationFrame(fadeFrame);
    $('music-play').textContent='播放';
  };
  $('music').onchange=event=>{
    const file=event.currentTarget.files[0];
    if(!file)return;
    audio.pause();
    if(audioURL)URL.revokeObjectURL(audioURL);
    audio.src=audioURL=URL.createObjectURL(file);
    $('music-controls').hidden=false;
    audio.play().catch(()=>showNotice('可点击“播放”启动本地音乐。'));
  };
  $('music-play').onclick=()=>{
    if(audio.paused)audio.play().catch(()=>showNotice('浏览器无法播放这个音乐文件。'));
    else audio.pause();
  };
  $('volume').oninput=event=>{audio.volume=Number(event.currentTarget.value);};
  if(media.music){
    audio.src=new URL(media.music,import.meta.url).href;
    $('music-controls').hidden=false;
    function startMusic(){
      if(audioURL||!audio.paused)return;
      audio.play().then(()=>{
        entry.removeEventListener('pointerup',startMusic);
        entry.removeEventListener('click',startMusic);
      }).catch(()=>{ /* The settings panel keeps a manual play button. */ });
    }
    entry.addEventListener('pointerup',startMusic);
    entry.addEventListener('click',startMusic);
  }

  handMagic.subscribeLock(locked=>{
    if(locked){
      const card=album.focus;
      lock={card,scale:card?.scale.x??1,start:performance.now(),from:1,to:5,value:1};
      $('lock').hidden=false;
    } else if(lock){
      state.albumRestoring=true;
      lock.start=performance.now();lock.from=lock.value;lock.to=1;
    }
  });

  function updateCountdown() {
    const now=new Date();
    let target=new Date(now.getFullYear(),11,25);
    if(now>target)target=new Date(now.getFullYear()+1,11,25);
    const seconds=Math.floor((target-now)/1000);
    const values=[Math.floor(seconds/86400),Math.floor(seconds/3600)%24,Math.floor(seconds/60)%60];
    for(const [i,id] of ['days','hours','minutes'].entries()){
      const face=$(id), value=String(values[i]).padStart(2,'0');
      if(face.textContent===value) continue;
      if(face.textContent!=='--'&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
        face.animate([{transform:'rotateX(47deg)',opacity:.54},{transform:'rotateX(0deg)',opacity:1}],
          {duration:310,easing:'ease-out'});
      }
      face.textContent=value;
    }
  }
  updateCountdown();
  setInterval(updateCountdown,10000);
  addEventListener('resize',()=>{garden.resize();if(lock)garden.render();});

  let sampleStart=0,sampleCount=0;
  function frame(now) {
    requestAnimationFrame(frame);
    const dt=Math.min(.06,(now-(lastFrame||now))/1000);
    const frameTime=now-lastFrame;
    lastFrame=now;
    selfie.update(now,frameTime);
    if(!cameraBox.hidden)cameraSparks(handMagic.cameraFeedback(now),dt);
    if(lock){
      sampleStart=sampleCount=0;
      const t=Math.min(1,(now-lock.start)/inspectionMotionMs);
      lock.value=lock.from+(lock.to-lock.from)*t*t*(3-2*t);
      lock.card?.scale.setScalar(lock.scale*lock.value);
      if(t<1||!lock.drawn||lock.to===1) garden.render();
      lock.drawn=t===1;
      if(testMode)document.documentElement.dataset.multiplier=String(lock.value);
      if(t===1&&lock.to===1){
        lock=null;state.albumRestoring=false;$('lock').hidden=true;
      }
      return;
    }
    if(!arrived&&start!==null){
      progress=Math.min(1,(now-start)/4000);
      entry.style.setProperty('--titles',String(Math.max(0,1-progress*2.7)));
      if(progress===1)arrive();
    }
    if(arrived){
      if(lastPinch!==state.pinch){
        const count=state.pinch-lastPinch;
        lastPinch=state.pinch;
        if(state.amount>.85)shiftPhoto(count);
      }
      handMagic.frame(dt,now);
      $('mode').textContent=state.target===1?'收拢圣诞树':'展开照片';
      $('album-nav').hidden=state.amount<.85;
      drawSparks(state,dt);
    }
    garden.balanceCameraLoad(frameTime,!cameraBox.hidden);
    garden.update(dt,state,progress,direction,!!pointer);
    if(arrived){
      album.update(state.amount,state.album,state.angle,dt);
      $('photo-label').textContent=album.label;
    }
    garden.render();
    if(testMode){
      document.documentElement.dataset.albumCount=String(album.count);
      document.documentElement.dataset.photoReady=String(album.focusedPhotoReady);
      if(!sampleStart) sampleStart=now;
      sampleCount++;
      if(now-sampleStart>=2400){
        document.documentElement.dataset.fps=String(Math.round(sampleCount*1000/(now-sampleStart)));
        document.documentElement.dataset.treeFits=String(arrived&&garden.treeFits());
        const cardY=album.focusViewportY();
        if(cardY!==null) document.documentElement.dataset.photoViewportY=cardY.toFixed(3);
        sampleStart=now;sampleCount=0;
      }
      document.documentElement.dataset.points=String(garden.renderer.info.render.points);
      document.documentElement.dataset.amount=String(state.amount);
      document.documentElement.dataset.album=String(state.album);
      document.documentElement.dataset.direction=String(state.angle);
      document.documentElement.dataset.multiplier='1';
    }
  }
  requestAnimationFrame(frame);

  if(testMode) {
    const panel=document.createElement('section');
    panel.className='test-panel';panel.setAttribute('aria-label','模拟手势');
    let x=.5,y=.5,pose='open';
    const landmarkSamples=()=>{
      const px=1-x;
      const points=Array.from({length:21},()=>({x:px,y}));
      points[0]={x:px,y:y+.14};
      points[4]={x:px-(pose==='fist'?.045:.174),y:y+(pose==='fist'?.025:-.022)};
      for(let finger=0;finger<4;finger++){
        const i=5+finger*4,u=px+(finger-1.5)*.058,s=(finger-1.5)*.015;
        points[i]={x:u,y:y+Math.abs(s)*.6};
        points[i+1]={x:u+s*.6,y:y-.055};
        points[i+2]={x:u+s*.9,y:y+(pose==='fist'?-.015:-.103)};
        points[i+3]={x:u+s*1.6,y:y+(pose==='fist'?.032:-.15)-Math.abs(s)*.12};
      }
      return points;
    };
    for(const [label,action] of [
      ['模拟张手',()=>{pose='open';}],['模拟握拳',()=>{pose='fist';}],
      ['模拟上滑',()=>{y=Math.max(.16,y-.20);}],['模拟下滑',()=>{y=Math.min(.84,y+.20);}],
      ['模拟左移',()=>{x=Math.max(.16,x-.075);}],['模拟右移',()=>{x=Math.min(.84,x+.075);}]
    ]){
      const button=document.createElement('button');
      button.textContent=label;
      button.onclick=()=>{
        action();
        if(!demo)demo=setInterval(()=>handMagic.accept(landmarkSamples()),65);
      };
      panel.append(button);
    }
    controls.append(panel);
  }
}
