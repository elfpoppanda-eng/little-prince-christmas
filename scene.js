import * as T from 'three';

const TAU=2*Math.PI;
const GROUND=-3.8;
const HEIGHT=12.6;
const TREE_SCALE=1.5;
const CLEARING=8.4;
const ease=T.MathUtils.smoothstep;
const MIN_TREE_PARTICLES=5000;
const MAX_TREE_PARTICLES=40000;

function randomGenerator(seed) {
  return () => ((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
}

function makePoints(count, place, scatter=false) {
  const random=randomGenerator(scatter?13000:count);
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
  if(scatter) geometry.setAttribute('scatterIndex',new T.BufferAttribute(Float32Array.from({length:count},(_,i)=>i*3),1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    defines:scatter?{TREE_SCATTER:1}:{},
    uniforms:{spread:{value:0},time:{value:0},color:{value:new T.Color(0xffbd60)},scale:{value:1},opacity:{value:1}},
    vertexShader:`
      attribute float size;
      attribute float phase;
      uniform float time;
      uniform float scale;
      varying float glimmer;
      #ifdef TREE_SCATTER
        attribute float scatterIndex;
        uniform float spread;
      #endif
      void main() {
        vec3 point=position;
        float pointLimit=14.;
        #ifdef TREE_SCATTER
          float drift=scatterIndex*.132+time*.28;
          point+=spread*vec3(
            cos(drift)*(4.+12.*(.5+.5*sin(scatterIndex*5.23))),
            sin(drift*1.41)*5.,
            sin(drift)*9.
          );
          pointLimit=21.;
        #endif
        vec4 p=modelViewMatrix*vec4(point,1.);
        gl_Position=projectionMatrix*p;
        glimmer=.68+.32*sin(phase+time*2.);
        gl_PointSize=clamp(size*scale*52./max(6.,-p.z),1.,pointLimit);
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
  gradient.addColorStop(0,'#fff8e5a8');
  gradient.addColorStop(.32,'#ffefd660');
  gradient.addColorStop(1,'#fff3df00');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,96,96);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const glow=new T.Sprite(new T.SpriteMaterial({map,depthWrite:false,blending:T.AdditiveBlending}));
  glow.position.set(0,GROUND+HEIGHT+.46,.1);
  glow.scale.setScalar(4.6);
  return glow;
}


function makeOrnaments(compact) {
  const count=compact?25:36;
  const material=new T.MeshPhysicalMaterial({color:0xe1ac56,metalness:.57,roughness:.23,clearcoat:1,
    clearcoatRoughness:.15,emissive:0x271603,emissiveIntensity:.65});
  const capMaterial=new T.MeshStandardMaterial({color:0xddba81,metalness:.52,roughness:.42});
  const spheres=new T.InstancedMesh(new T.SphereGeometry(1,14,11),material,count);
  const caps=new T.InstancedMesh(new T.CylinderGeometry(.23,.31,.28,8),capMaterial,count);
  const group=new T.Group(), transform=new T.Object3D(), random=randomGenerator(25741);
  group.add(spheres,caps);
  for(let i=0;i<count;i++){
    const height=.09+.73*(i+random())/count;
    const angle=(i*2.399963+random()*.87)%TAU;
    const radius=4.63*(1-height)**.92*(.95+random()*.11);
    const size=.089+random()*.13;
    const y=GROUND+height*HEIGHT;
    transform.position.set(Math.cos(angle)*radius,y,Math.sin(angle)*radius);
    transform.scale.setScalar(size);transform.updateMatrix();spheres.setMatrixAt(i,transform.matrix);
    transform.position.y=y+size*.98;transform.updateMatrix();caps.setMatrixAt(i,transform.matrix);
  }
  spheres.instanceMatrix.needsUpdate=caps.instanceMatrix.needsUpdate=true;
  return {group,material};
}

function makeMeteors(scene) {
  const geometry=new T.PlaneGeometry(1,1);
  const trails=Array.from({length:2},()=>{
    const material=new T.ShaderMaterial({
      depthWrite:false,transparent:true,blending:T.AdditiveBlending,
      uniforms:{strength:{value:0}},
      vertexShader:`varying vec2 coord;void main(){
        coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader:`varying vec2 coord;uniform float strength;void main(){
        float x=coord.x;
        float tail=smoothstep(.02,.86,x)*(1.-smoothstep(.89,1.,x));
        float streak=exp(-pow((coord.y-.5)/(0.09+x*.17),2.))*tail;
        float core=exp(-pow((x-.90)*38.,2.)-pow((coord.y-.5)*4.,2.));
        gl_FragColor=vec4(.76,.87,1.,(streak*.64+core)*strength);
      }`
    });
    const mesh=new T.Mesh(geometry,material);
    mesh.visible=false;scene.add(mesh);
    return {mesh,start:0,duration:1,x:0,y:0,sign:1,slope:.2,travel:20};
  });
  let next=13+Math.random()*16;
  function launch(trail,time,aspect){
    const sign=Math.random()>.5?1:-1;
    const span=Math.min(36,23*aspect);
    trail.start=time;trail.duration=.65+Math.random()*.53;
    trail.x=-sign*span*(.55+Math.random()*.49);
    trail.y=16+Math.random()*13;trail.sign=sign;
    trail.slope=.12+Math.random()*.20;trail.travel=Math.min(30,13+16*aspect);
    trail.mesh.rotation.z=-trail.slope*sign+(sign===1?0:Math.PI);
    trail.mesh.scale.set(3.8+Math.random()*3.1,.24,1);
    trail.mesh.visible=true;
  }
  return (time,aspect)=>{
    if(time>=next){
      launch(trails[0],time,aspect);
      if(Math.random()<.07) launch(trails[1],time+.14,aspect);
      next=time+18+Math.random()*37;
    }
    for(const trail of trails) if(trail.mesh.visible){
      const f=(time-trail.start)/trail.duration;
      if(f>1){trail.mesh.visible=false;continue;}
      trail.mesh.material.uniforms.strength.value=f<0?0:ease(f,0,.17)*(1-ease(f,.58,1))*.82;
      trail.mesh.position.set(trail.x+trail.sign*trail.travel*f,trail.y-f*trail.travel*trail.slope,-41);
    }
  };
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
  // Draw the translucent ground first so it cannot wash out the tree's lower lights.
  snowfield.renderOrder=-1;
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
  const pixelRatio=Math.min(devicePixelRatio,compact?1.15:1.55);
  renderer.setPixelRatio(pixelRatio);
  const scene=new T.Scene();
  scene.background=new T.Color('#080b17');
  scene.fog=new T.FogExp2(0x080b17,.016);
  const camera=new T.PerspectiveCamera(44,1,.08,170);
  const world=new T.Group(), album=new T.Group(), treeRig=new T.Group();
  scene.add(world,album);
  world.add(treeRig);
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
  const ornaments=makeOrnaments(compact);
  treeRig.add(star,glow,ornaments.group);
  const tree=makePoints(MAX_TREE_PARTICLES,(random,i)=>{
    const y=random()**1.03;
    const a=i%7===0?y*TAU*6:random()*TAU;
    const layers=.89+.11*Math.cos(y*TAU*13);
    const radius=4.65*(1-y)**.92*layers*(i%7===0?1.08:.43+.57*Math.sqrt(random()));
    return [Math.cos(a)*radius,GROUND+y*HEIGHT,Math.sin(a)*radius];
  },true);
  tree.material.uniforms.scale.value=4.7*1.5;
  treeRig.add(tree.object);
  function setParticleCount(count) {
    const active=T.MathUtils.clamp(Math.round(count),MIN_TREE_PARTICLES,MAX_TREE_PARTICLES);
    tree.geometry.setDrawRange(0,active);
    tree.material.uniforms.opacity.value=Math.min(1,.82*(12000/active)**.78);
  }
  setParticleCount(particleCount);
  const sky=makePoints(compact?880:1700,random=>[(random()-.5)*170,2+random()*65,-35-random()*76]);
  sky.material.uniforms.color.value.set(0xc8dcff);
  sky.material.uniforms.scale.value=5.8;
  scene.add(sky.object);
  const snowfall=makePoints(compact?220:380,random=>[(random()-.5)*74,random()*34,random()*75-47]);
  const meteors=makeMeteors(scene);
  const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let nightTime=0,idleAngle=0,idleVelocity=0;
  function setParticleColor(color){
    tree.material.uniforms.color.value.set(color);
    key.color.set(color);
    glow.material.color.set(color);
    star.material.color.set(color);
    star.material.emissive.set(color);
  }
  function setOrnamentColor(color){
    ornaments.material.color.set(color);
    ornaments.material.emissive.set(color).multiplyScalar(.075);
  }
  snowfall.material.uniforms.color.value.set(0xf7e8ff);
  snowfall.material.uniforms.scale.value=3.4;
  snowfall.material.uniforms.opacity.value=0;
  scene.add(snowfall.object);
  const entrance=createEntrance(scene,compact);
  const focus=new T.Vector3();
  const fitCamera=new T.PerspectiveCamera(camera.fov,1,camera.near,camera.far);
  const projected=new T.Vector3();
  const treeOutline=[];
  for(const level of [0,.23,.50,.77,1]){
    const y=GROUND+level*HEIGHT*TREE_SCALE;
    const radius=4.65*1.08*TREE_SCALE*(1-level)**.92+.17;
    for(let i=0;i<10;i++){
      const angle=i*TAU/10;
      treeOutline.push(new T.Vector3(Math.sin(angle)*radius,y,Math.cos(angle)*radius));
    }
  }
  treeOutline.push(new T.Vector3(0,GROUND+(HEIGHT+.46+.88)*TREE_SCALE,0));
  let upright=false,lowFrame=-.88,highFrame=.89,minDistance=0,normalDistance=30.7;
  let zoom=1;

  function fitsTree(view) {
    return treeOutline.every(point=>{
      projected.copy(point).project(view);
      return Math.abs(projected.x)<.94&&projected.y>lowFrame&&projected.y<highFrame;
    });
  }
  function fitDistance(view) {
    const height=canvas.clientHeight;
    upright=view.aspect<.82;
    highFrame=upright?Math.max(.29,1-2*159/Math.max(1,height)):.89;
    const targetY=upright?8.65:5.9;
    fitCamera.aspect=view.aspect;
    fitCamera.updateProjectionMatrix();
    let near=16,far=Math.max(64,73/Math.max(.25,view.aspect));
    for(let steps=0;steps<15;steps++){
      const middle=(near+far)*.5;
      fitCamera.position.set(0,5.3,middle);
      fitCamera.lookAt(0,targetY,0);
      fitCamera.updateMatrixWorld();
      if(fitsTree(fitCamera))far=middle;
      else near=middle;
    }
    minDistance=far;
    normalDistance=Math.max(minDistance,upright?39.4:30.7);
  }
  let elapsed=0;
  let load=0,cameraReduced=false;
  function balanceCameraLoad(frameTime,cameraActive){
    if(cameraActive&&frameTime>0&&frameTime<120) load+=((frameTime>37?1:0)-load)*.033;
    else if(!cameraActive) load=0;
    const reduced=cameraActive&&(cameraReduced?load>.25:load>.62);
    if(reduced===cameraReduced)return;
    cameraReduced=reduced;
    renderer.setPixelRatio(reduced?Math.max(.82,pixelRatio*.79):pixelRatio);
  }
  function resize() {
    camera.aspect=canvas.clientWidth/Math.max(1,canvas.clientHeight);
    renderer.setSize(canvas.clientWidth,canvas.clientHeight,false);
    camera.updateProjectionMatrix();
    fitDistance(camera);
  }
  function update(dt,state,progress,direction,pointerActive) {
    elapsed+=dt;
    const travel=ease(progress,.04,1);
    const reveal=ease(progress,.52,1);
    const scale=1+(TREE_SCALE-1)*reveal;
    const distance=Math.max(minDistance,normalDistance/zoom);
    camera.position.set(0,2+travel*3.3,46+(distance-46)*travel);
    focus.set(0,2+(upright?6.65:3.9)*reveal,0);
    treeRig.scale.setScalar(scale);
    treeRig.position.y=GROUND*(1-scale);
    const idle=!reduceMotion.matches&&progress===1&&!state.tracking&&!pointerActive&&state.amount<.04&&
      Math.abs(state.angleTarget-state.angle)<.015;
    idleVelocity=T.MathUtils.damp(idleVelocity,idle?.105:0,idle?1.25:5.6,dt);
    idleAngle+=idleVelocity*dt;
    treeRig.rotation.y=idleAngle;
    if(progress===1) nightTime+=dt;
    if(!reduceMotion.matches)meteors(nightTime,camera.aspect);
    camera.lookAt(focus);
    camera.updateMatrixWorld();
    world.rotation.y=state.angle;
    world.updateMatrixWorld(true);
    entrance(progress,elapsed,direction);
    tree.material.uniforms.time.value=elapsed;
    sky.material.uniforms.time.value=elapsed;
    snowfall.material.uniforms.time.value=elapsed;
    snowfall.material.uniforms.opacity.value=ease(progress,.79,1)*.66;
    tree.material.uniforms.spread.value=state.amount;
    const s=snowfall.positions,o=snowfall.locations;
    for(let i=0;i<s.length;i+=3){
      s[i]=o[i]+Math.sin(i+elapsed*.37)*(.22+i%9*.075);
      s[i+1]=GROUND+((o[i+1]-elapsed*(.38+i%11*.065))%34+34)%34;
    }
    snowfall.geometry.attributes.position.needsUpdate=true;
    star.scale.setScalar(1-.62*state.amount);
    star.rotation.y=-world.rotation.y-idleAngle+Math.sin(elapsed*.36)*.14;
    const ornamentScale=1-ease(state.amount,.03,.56);
    ornaments.group.visible=ornamentScale>.004;
    ornaments.group.scale.setScalar(Math.max(.004,ornamentScale));
    ornaments.group.position.y=GROUND*(1-ornamentScale);
    glow.material.opacity=(1-.78*state.amount)*(.84+.1*Math.sin(elapsed*2));
  }
  const render=()=>renderer.render(scene,camera);
  resize();
  return {album,camera,renderer,resize,update,render,balanceCameraLoad,setParticleCount,setParticleColor,setOrnamentColor,
    treeFits(){return fitsTree(camera);},
    zoomBy(delta){zoom=T.MathUtils.clamp(zoom*Math.exp(-delta*.001),.72,Math.max(1,normalDistance/minDistance));}
  };
}
