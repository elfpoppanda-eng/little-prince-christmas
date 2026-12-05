import * as T from 'three';
import {plantGarden} from './roses/garden-layout.js';
import {growScannedGarden} from './roses/scanned-garden.js';

const TAU=2*Math.PI;
const GROUND=-3.8;
const HEIGHT=12.6;
const CLEARING=8.4;
const ease=T.MathUtils.smoothstep;
const MIN_TREE_PARTICLES=5000;
const MAX_TREE_PARTICLES=13000;

function randomGenerator(seed) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

function makePoints(count, place) {
  const random=randomGenerator(count);
  const locations=new Float32Array(count*3);
  const positions=new Float32Array(count*3);
  const sizes=new Float32Array(count);
  const phases=new Float32Array(count);
  for(let i=0;i<count;i++) {
    locations.set(place(random,i),i*3);
    sizes[i]=.35+random()**2*1.65;
    phases[i]=random()*TAU;
  }
  positions.set(locations);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('size',new T.BufferAttribute(sizes,1));
  geometry.setAttribute('phase',new T.BufferAttribute(phases,1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:{value:0},color:{value:new T.Color(0xffbd60)},scale:{value:1},opacity:{value:1}},
    vertexShader:`
      attribute float size;
      attribute float phase;
      uniform float time;
      uniform float scale;
      varying float glimmer;
      void main() {
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        glimmer=.68+.32*sin(phase+time*2.);
        gl_PointSize=clamp(size*scale*52./max(6.,-p.z),1.,14.);
      }
    `,
    fragmentShader:`
      uniform vec3 color;
      uniform float opacity;
      varying float glimmer;
      void main() {
        float r=2.*length(gl_PointCoord-.5);
        float glow=(exp(-3.8*r*r)*.42+exp(-17.*r*r)*.85)*(1.-smoothstep(.58,1.,r));
        gl_FragColor=vec4(color,glow*glimmer*opacity);
        #include <colorspace_fragment>
      }
    `
  });
  const object=new T.Points(geometry,material);
  object.frustumCulled=false;
  return {object,locations,positions,geometry,material};
}

function makeStar() {
  const shape=new T.Shape();
  for(let i=0;i<10;i++){
    const angle=Math.PI/2+i*TAU/10;
    const radius=i%2?.38:.82;
    const x=Math.cos(angle)*radius,y=Math.sin(angle)*radius;
    if(i===0) shape.moveTo(x,y);
    else shape.lineTo(x,y);
  }
  shape.closePath();
  const mesh=new T.Mesh(new T.ExtrudeGeometry(shape,{depth:.14,bevelThickness:.045,bevelSize:.045,bevelSegments:2,steps:1}),
    new T.MeshStandardMaterial({color:0xffcc6d,emissive:0xffa932,emissiveIntensity:1.7}));
  mesh.position.set(0,GROUND+HEIGHT+.46,0);
  return mesh;
}

function makeStarGlow() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#ffe5a9a8');
  gradient.addColorStop(.32,'#ff9d4260');
  gradient.addColorStop(1,'#fc9e3500');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const glow=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,blending:T.AdditiveBlending}));
  glow.position.set(0,GROUND+HEIGHT+.46,.1);
  glow.scale.setScalar(4.6);
  return glow;
}

function makeSnowfield() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d');
  const gradient=ctx.createRadialGradient(256,256,12,256,256,255);
  for(const [stop,color] of [[0,'#fff1ce'],[.26,'#e5d3ba'],[.63,'#a99ca8'],[.87,'#696478'],[1,'#3a344500']]) {
    gradient.addColorStop(stop,color);
  }
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,512,512);
  const random=randomGenerator(435);
  for(let i=0;i<12000;i++){
    const x=random()*512,y=random()*512;
    if(Math.hypot(x-256,y-256)>244) continue;
    ctx.fillStyle=i%2?'#fff6e92a':'#30284923';
    ctx.fillRect(x,y,1+random()*4,1+random()*2);
  }
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const snowfield=new T.Mesh(new T.PlaneGeometry(2*CLEARING,2*CLEARING),
    new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  snowfield.rotation.x=-Math.PI/2;
  snowfield.position.y=GROUND+.02;
  return snowfield;
}

function createEntrance(scene,compact) {
  const loader=new T.TextureLoader();
  const textures=Array.from({length:5},(_,i)=>{
    const texture=loader.load(new URL('./roses/crowns/crown-'+i+'.webp',import.meta.url).href);
    texture.colorSpace=T.SRGBColorSpace;
    return texture;
  });
  const shapes=textures.map(map=>new T.MeshBasicMaterial({map,alphaTest:.27,side:T.DoubleSide,color:0xe0c7c9}));
  const geometry=new T.PlaneGeometry(1.25,1);
  const random=randomGenerator(870972);
  const layers=Array.from({length:5},(_,layer)=>{
    const group=new T.Group();
    const z=41-layer*3.5;
    const distance=46-z;
    const columns=compact?7:10;
    for(let y=-2;y<=2;y++) for(let x=-columns/2;x<=columns/2;x++){
      const rose=new T.Mesh(geometry,shapes[Math.floor(random()*shapes.length)]);
      rose.position.set(x*distance*.22+(random()-.5)*distance*.13,
        2+y*distance*.22+(random()-.5)*distance*.11,z+(random()-.5)*1.8);
      rose.rotation.set((random()-.5)*.38,(random()-.5)*.52,(random()-.5)*.9);
      rose.scale.setScalar(distance*(.26+random()*.13));
      rose.userData={x:rose.position.x,y:rose.position.y,roll:rose.rotation.z,side:rose.position.x<0?-1:1,phase:random()*TAU};
      group.add(rose);
    }
    scene.add(group);
    return group;
  });
  return (progress,time,direction)=>{
    for(const [index,layer] of layers.entries()) {
      const start=index*.105;
      const move=ease(progress,start,start+.54);
      for(const rose of layer.children) {
        const {x,y,roll,side,phase}=rose.userData;
        rose.position.x=x+side*move*(12+index*2.2);
        rose.position.y=y-move*(2.2+index*.36);
        rose.rotation.z=roll-side*(move*.58+Math.sin((progress-start)*17)*move*(1-move)*.17)+.026*Math.sin(time+phase);
        rose.rotation.y=direction*side*move*.45;
      }
    }
  };
}

export function createGarden(canvas,compact,particleCount) {
  const renderer=new T.WebGLRenderer({canvas,alpha:false,antialias:!compact,powerPreference:'high-performance'});
  renderer.outputColorSpace=T.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(devicePixelRatio,compact?1.15:1.55));
  const scene=new T.Scene();
  scene.background=new T.Color('#080b17');
  scene.fog=new T.FogExp2(0x080b17,.016);
  const camera=new T.PerspectiveCamera(44,1,.08,170);
  const world=new T.Group(), garden=new T.Group(), album=new T.Group();
  scene.add(world,album);
  world.add(garden);
  scene.add(new T.HemisphereLight(0xe7d7f4,0x61494c,1.85));
  const rim=new T.DirectionalLight(0xffd2a6,2.5);
  rim.position.set(-14,18,-13);
  scene.add(rim);
  const key=new T.PointLight(0xffbc68,150,21,2);
  key.position.set(0,1.15,0);
  world.add(key,makeSnowfield());
  const earth=new T.Mesh(new T.PlaneGeometry(180,180),new T.MeshBasicMaterial({color:0x17101b}));
  earth.rotation.x=-Math.PI/2;earth.position.y=GROUND-.045;
  scene.add(earth);
  const star=makeStar();
  const glow=makeStarGlow();
  world.add(star,glow);
  const tree=makePoints(MAX_TREE_PARTICLES,(random,i)=>{
    const y=random()**1.03;
    const a=i%7===0?y*TAU*6:random()*TAU;
    const layers=.89+.11*Math.cos(y*TAU*13);
    const radius=4.65*(1-y)**.92*layers*(i%7===0?1.08:.43+.57*Math.sqrt(random()));
    return [Math.cos(a)*radius,GROUND+y*HEIGHT,Math.sin(a)*radius];
  });
  tree.material.uniforms.scale.value=4.7;
  world.add(tree.object);
  let activeParticles, treeWasSpread=false;
  function setParticleCount(count) {
    activeParticles=T.MathUtils.clamp(Math.round(count),MIN_TREE_PARTICLES,MAX_TREE_PARTICLES);
    tree.geometry.setDrawRange(0,activeParticles);
    treeWasSpread=true;
  }
  setParticleCount(particleCount);
  const sky=makePoints(compact?880:1700,random=>[(random()-.5)*170,2+random()*65,-35-random()*76]);
  sky.material.uniforms.color.value.set(0xc8dcff);
  sky.material.uniforms.scale.value=5.8;
  scene.add(sky.object);
  const snowfall=makePoints(compact?240:520,random=>[(random()-.5)*62,random()*29,(random()-.5)*70]);
  snowfall.material.uniforms.color.value.set(0xf7e8ff);
  snowfall.material.uniforms.scale.value=2.8;
  snowfall.material.uniforms.opacity.value=0;
  scene.add(snowfall.object);
  const entrance=createEntrance(scene,compact);
  const plants=[];
  plantGarden(garden,(_,group)=>{for(const plant of group) plants.push(plant);},{ground:GROUND,clearing:CLEARING,compact});
  let field;
  const ready=growScannedGarden(T,garden,plants,compact).then(value=>{
    field=value;
    document.documentElement.dataset.roseCount=String(field.stats.count);
  });

  const focus=new T.Vector3();
  const viewport=new T.Vector2();
  let zoom=1;
  let elapsed=0;
  function resize() {
    camera.aspect=canvas.clientWidth/canvas.clientHeight;
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    camera.updateProjectionMatrix();
  }
  function update(dt,state,progress,direction) {
    elapsed+=dt;
    const travel=ease(progress,.04,1);
    camera.position.set(0,2+travel*2.8,46+(30.1/zoom-46)*travel);
    focus.set(0,2+(camera.aspect<.9?.35:.85)*travel,0);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    world.rotation.y=state.angle;
    world.updateMatrixWorld(true);
    entrance(progress,elapsed,direction);
    field?.update(camera,renderer.getSize(viewport));
    tree.material.uniforms.time.value=elapsed;
    sky.material.uniforms.time.value=elapsed;
    snowfall.material.uniforms.time.value=elapsed;
    snowfall.material.uniforms.opacity.value=ease(progress,.72,1)*.82;
    if(state.amount>0||treeWasSpread){
      const p=tree.positions,q=tree.locations;
      const limit=activeParticles*3;
      if(state.amount===0) p.set(q.subarray(0,limit));
      else for(let i=0;i<limit;i+=3){
        const phase=i*.132+elapsed*.28;
        p[i]=q[i]+Math.cos(phase)*state.amount*(4+12*(.5+.5*Math.sin(i*5.23)));
        p[i+1]=q[i+1]+Math.sin(phase*1.41)*state.amount*5;
        p[i+2]=q[i+2]+Math.sin(phase)*state.amount*9;
      }
      const position=tree.geometry.attributes.position;
      position.addUpdateRange(0,limit);
      position.needsUpdate=true;
      treeWasSpread=state.amount>0;
    }
    const s=snowfall.positions,o=snowfall.locations;
    for(let i=0;i<s.length;i+=3){
      s[i]=o[i]+Math.sin(i+elapsed*.48)*1.15;
      s[i+1]=GROUND+((o[i+1]-elapsed*(.45+i%7*.1))%29+29)%29;
    }
    snowfall.geometry.attributes.position.needsUpdate=true;
    star.scale.setScalar(1-.62*state.amount);
    star.rotation.y=elapsed*.23;
    glow.material.opacity=(1-.78*state.amount)*(.84+.1*Math.sin(elapsed*2));
  }
  const render=()=>renderer.render(scene,camera);
  resize();
  return {album,camera,renderer,ready,resize,update,render,setParticleCount,zoomBy(delta){zoom=T.MathUtils.clamp(zoom*Math.exp(-delta*.001),.72,1.4);}};
}
