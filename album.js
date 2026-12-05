import * as T from 'three';
import {focusedPhoto,photoAngle,tau} from './roses/hand-magic.js';
import media from './sharing-media.js';

const plane=new T.PlaneGeometry(1,1);
const border=new T.MeshBasicMaterial({color:0xe3b985});
const MAX_LIVE_TEXTURES=12;
const demo=Array.from({length:8},(_,i)=>({title:['初冬','星光','红玫瑰','夜雪','冬日来信','暖灯','平安夜','我们的花园'][i],demo:i}));
const openingPhotos=media.photos.length?media.photos:demo;

function imageSurface(entry,bitmap) {
  const canvas=document.createElement('canvas');
  canvas.width=360;canvas.height=450;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#f4dfbf';ctx.fillRect(0,0,360,450);
  if(bitmap){
    const zoom=Math.min(334/bitmap.width,377/bitmap.height);
    const w=bitmap.width*zoom,h=bitmap.height*zoom;
    ctx.fillStyle='#211420';ctx.fillRect(13,13,334,377);
    ctx.drawImage(bitmap,(360-w)/2,13+(377-h)/2,w,h);
  } else {
    const glow=ctx.createRadialGradient(245,126,0,226,201,294);
    glow.addColorStop(0,['#734348','#604c74','#763044','#435979'][entry.demo%4]);
    glow.addColorStop(1,'#151121');
    ctx.fillStyle=glow;ctx.fillRect(13,13,334,377);
    for(let i=0;i<65;i++){
      ctx.fillStyle=i%3===0?'#eed1aacc':'#efdaee65';
      const x=17+(i*67+entry.demo*13)%325,y=17+(i*i*111+entry.demo*31)%369;
      ctx.fillRect(x,y,1+i%3,1+i%3);
    }
    ctx.font='54px Georgia';ctx.textAlign='center';ctx.fillStyle='#ffdf9e';ctx.fillText('✦',180,210);
  }
  ctx.textAlign='center';ctx.fillStyle='#341324';ctx.font='20px serif';
  ctx.fillText(entry.title,180,425,315);
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

function albumDatabase() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('little-prince-winter-garden',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('memories');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
async function store(operation,entries) {
  const db=await albumDatabase();
  try {
    return await new Promise((resolve,reject)=>{
      const transaction=db.transaction('memories',operation==='get'?'readonly':'readwrite');
      const table=transaction.objectStore('memories');
      const request=operation==='get'?table.get('entries'):table.put(entries,'entries');
      transaction.oncomplete=()=>resolve(request.result);
      transaction.onerror=()=>reject(transaction.error);
      transaction.onabort=()=>reject(transaction.error);
    });
  } finally { db.close(); }
}

async function prepare(file) {
  const bitmap=await createImageBitmap(file);
  try {
    const scale=Math.min(1,960/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/webp',.86));
    if(!blob) throw new Error('照片转换失败');
    return {title:file.name.replace(/\.[^.]+$/, ''),blob};
  } finally { bitmap.close(); }
}

export function createAlbum(group,camera) {
  let cards=[],custom=[],front=0,previousFront=-1,wasBrowsing=null,elapsed=0;
  const cameraPosition=new T.Vector3(), cameraDirection=new T.Vector3(), projected=new T.Vector3();
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  function setCards(entries) {
    for(const card of cards) {
      card.disposed=true;
      card.picture.material.map?.dispose();
      card.picture.material.dispose();
    }
    group.clear();
    cards=entries.map(entry=>{
      const node=new T.Group();
      const rim=new T.Mesh(plane,border);
      rim.scale.set(.92,1.145,1);
      const picture=new T.Mesh(plane,new T.MeshBasicMaterial({color:0x3e2939}));
      picture.scale.set(.89,1.11,1);picture.position.z=.006;
      node.add(rim,picture);
      group.add(node);
      return {node,entry,picture,wanted:false,loading:false};
    });
    previousFront=-1;
  }
  async function texture(card) {
    let bitmap;
    try {
      let blob=card.entry.blob;
      if(card.entry.file){
        const response=await fetch(new URL(card.entry.file,import.meta.url));
        if(!response.ok) throw new Error('相册照片加载失败');
        blob=await response.blob();
      }
      if(card.disposed||!card.wanted) return;
      if(blob) bitmap=await createImageBitmap(blob);
      if(card.disposed||!card.wanted) return;
      card.picture.material.map=imageSurface(card.entry,bitmap);
      card.picture.material.needsUpdate=true;
    } finally {
      bitmap?.close();
      card.loading=false;
    }
  }
  function update(amount,phase,treeAngle,dt) {
    elapsed+=dt;
    const browsing=amount>.12;
    const idleCount=Math.min(cards.length,MAX_LIVE_TEXTURES);
    const drift=reduceMotion.matches?0:elapsed;
    front=focusedPhoto(cards.length,phase);
    if(previousFront!==front||wasBrowsing!==browsing) {
      wasBrowsing=browsing;
      previousFront=front;
      const visible=[...cards.keys()].sort((a,b)=>
        Math.abs(photoAngle(a,cards.length,phase))-Math.abs(photoAngle(b,cards.length,phase)));
      const near=new Set((browsing?visible:[...cards.keys()]).slice(0,MAX_LIVE_TEXTURES));
      for(const [i,card] of cards.entries()) {
        card.wanted=near.has(i);
        const material=card.picture.material;
        if(card.wanted&&!material.map&&!card.loading){
          card.loading=true;
          texture(card).catch(()=>{ card.loading=false; });
        } else if(!card.wanted&&material.map){
          material.map.dispose();material.map=null;material.needsUpdate=true;
        }
      }
    }
    camera.getWorldPosition(cameraPosition);
    camera.getWorldDirection(cameraDirection);
    const radius=Math.min(14,7.5+cards.length*.14);
    const transition=amount*amount*(3-2*amount);
    for(const [i,{node,picture}] of cards.entries()) {
      const offset=photoAngle(i,cards.length,phase);
      const z=(1+Math.cos(offset))*.5;
      const focus=Math.max(0,1-Math.abs(offset)/(tau/cards.length))**2;
      node.visible=i<idleCount||browsing;
      if(!node.visible) continue;
      const seed=(i*37%17)/17;
      const y=.1+(i*7%13)*.98+Math.sin(drift*.78+i*1.97)*.23;
      const distance=7.35+seed*2.1+Math.max(0,4-y)*.13;
      const angle=i*tau/idleCount+seed*.42+treeAngle+drift*(1-transition)*.027;
      const browseZ=(z*2-1)*radius;
      const browseY=cameraPosition.y+(browseZ-cameraPosition.z)*cameraDirection.y/cameraDirection.z+
        .62*Math.sin(offset)**2;
      node.position.set(
        T.MathUtils.lerp(Math.sin(angle)*distance,Math.sin(offset)*radius,transition),
        T.MathUtils.lerp(y,browseY,transition),
        T.MathUtils.lerp(Math.cos(angle)*distance,browseZ,transition),
      );
      node.lookAt(cameraPosition);
      node.rotateY((Math.sin(i*1.71+drift*.19)*.93)*(1-transition));
      node.rotateX((seed-.5)*.42*(1-transition));
      node.rotateZ((seed-.5)*.26*(1-transition));
      node.scale.setScalar(T.MathUtils.lerp(.89+seed*.49,.85+z*.45+focus*1.2,transition));
      const depth=(1+Math.cos(angle))*.5;
      const idleLight=.58+depth*.31;
      const activeLight=picture.material.map ? .36+.49*z+.15*focus:.23+.32*z;
      picture.material.color.setScalar(T.MathUtils.lerp(idleLight,activeLight,transition));
    }
  }
  setCards(openingPhotos);
  return {
    update,
    get count(){return cards.length;},
    get focus(){return cards[front]?.node;},
    get label(){return cards[front]?.entry.title||'';},
    get focusedPhotoReady(){return !!cards[front]?.picture.material.map;},
    get isCustom(){return custom.length>0;},
    focusViewportY(){
      const node=cards[front]?.node;
      return node?(1-node.getWorldPosition(projected).project(camera).y)*.5:null;
    },
    async load() {
      custom=(await store('get'))||[];
      if(custom.length) setCards(custom);
    },
    async add(files) {
      const entries=[];
      for(const file of files) {
        try { entries.push(await prepare(file)); } catch { /* Unsupported photos are skipped. */ }
      }
      if(entries.length===0) return 0;
      const next=custom.concat(entries);
      await store('put',next);
      custom=next;
      setCards(custom);
      return entries.length;
    },
    async clear() {
      await store('put',[]);
      custom=[];
      setCards(openingPhotos);
    }
  };
}
