const round=(value,low,high)=>Math.min(high,Math.max(low,value));
const rate=(seconds,speed)=>1-Math.exp(-seconds*speed);
const engine=new URL('./selfie-engine/',import.meta.url);
const landmarkIds=[10,33,263,234,454,152,1,61,291];

const vertex=`
attribute vec2 corner;
varying vec2 uv;
void main(){
  uv=vec2(.5+.5*corner.x,.5-.5*corner.y);
  gl_Position=vec4(corner,0.,1.);
}
`;
const fragment=`
precision mediump float;
varying vec2 uv;
uniform sampler2D video;
uniform vec2 origin, horizon, radii, pixel, displaySize;
uniform vec4 details;
uniform float strength;
vec3 sampleVideo(vec2 p){return texture2D(video,clamp(vec2(1.-p.x,p.y),0.,1.)).rgb;}
float luma(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
  vec2 delta=(uv-origin)*displaySize;
  vec2 vertical=vec2(-horizon.y,horizon.x);
  vec2 p=vec2(dot(delta,horizon),dot(delta,vertical))/radii;
  float jaw=smoothstep(.03,.64,p.y)*(1.-smoothstep(.78,1.24,p.y));
  float side=smoothstep(.40,.80,abs(p.x))*(1.-smoothstep(.94,1.24,abs(p.x)));
  float chin=exp(-12.*p.x*p.x)*smoothstep(.49,.87,p.y)*(1.-smoothstep(.93,1.22,p.y));
  vec2 shift=horizon*(p.x*radii.x*side*jaw*.043)-vertical*(radii.y*chin*.039);
  vec2 q=uv+strength*shift/displaySize;

  vec3 c=sampleVideo(q);
  float softness=(1.-smoothstep(.69,.99,length(vec2(p.x,p.y*.92))))*strength;
  if(softness>.004){
    float eyes=exp(-pow((p.y-details.x)*7.4,2.))*(1.-smoothstep(.64,.94,abs(p.x)));
    float mouth=exp(-pow((p.y-details.y)*8.1,2.))*exp(-5.*p.x*p.x);
    float chroma=smoothstep(-.045,.052,c.r-c.b);
    float skin=softness*(.48+.52*chroma)*(1.-.90*max(eyes,mouth));
    vec3 accum=c;
    float total=1.;
    for(int i=0;i<4;i++){
      vec2 dir=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.);
      vec3 neighbor=sampleVideo(q+pixel*dir*1.65);
      float weight=1.-smoothstep(.025,.115,abs(luma(neighbor)-luma(c)));
      accum+=neighbor*weight;
      total+=weight;
    }
    c=mix(c,accum/total,skin*.20);
    float lift=softness*(.47+.53*chroma)*(.050+.032*luma(c))*(1.-smoothstep(.62,1.,luma(c)));
    c+=lift*vec3(1.,.96,.93)*(1.-.28*max(eyes,mouth));
  }
  gl_FragColor=vec4(c,1.);
}
`;

function videoEffect(canvas) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'low-power'});
  if(!gl)return null;
  const compile=(type,source)=>{
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  const program=gl.createProgram();
  gl.attachShader(program,compile(gl.VERTEX_SHADER,vertex));
  gl.attachShader(program,compile(gl.FRAGMENT_SHADER,fragment));
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const corner=gl.getAttribLocation(program,'corner');
  gl.enableVertexAttribArray(corner);gl.vertexAttribPointer(corner,2,gl.FLOAT,false,0,0);
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
  for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
  const loc=Object.fromEntries(['video','origin','horizon','radii','pixel','displaySize','details','strength'].map(name=>[name,gl.getUniformLocation(program,name)]));
  gl.uniform1i(loc.video,0);
  let sourceWidth=0,sourceHeight=0;
  return (video,pose,strength)=>{
    gl.viewport(0,0,canvas.width,canvas.height);
    if(sourceWidth!==video.videoWidth||sourceHeight!==video.videoHeight){
      sourceWidth=video.videoWidth;sourceHeight=video.videoHeight;
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,video);
    }else gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,gl.RGBA,gl.UNSIGNED_BYTE,video);
    gl.uniform2f(loc.origin,pose.x,pose.y);
    gl.uniform2f(loc.horizon,Math.cos(pose.angle),Math.sin(pose.angle));
    gl.uniform2f(loc.radii,pose.width*.50,pose.height*.50);
    gl.uniform2f(loc.pixel,1/sourceWidth,1/sourceHeight);
    gl.uniform2f(loc.displaySize,canvas.width,canvas.height);
    gl.uniform4f(loc.details,pose.eyes,pose.mouth,0,0);
    gl.uniform1f(loc.strength,strength);
    gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
  };
}

export function facePose(points,width,height) {
  if(!points||points.length!==9)return null;
  const px=p=>[(1-p[0])*width,p[1]*height];
  const [top,a,b,left,right,chin,nose,lip1,lip2]=points.map(px);
  const [eyeLeft,eyeRight]=a[0]<b[0]?[a,b]:[b,a];
  const angle=Math.atan2(eyeRight[1]-eyeLeft[1],eyeRight[0]-eyeLeft[0]);
  const hx=Math.cos(angle),hy=Math.sin(angle);
  const vertical=p=>(p[1]-top[1])*hx-(p[0]-top[0])*hy;
  const horizontal=(p,q)=>(p[0]-q[0])*hx+(p[1]-q[1])*hy;
  const span=Math.abs(horizontal(left,right)),faceHeight=vertical(chin);
  if(!Number.isFinite(faceHeight)||!Number.isFinite(span)||span<width*.09||faceHeight<height*.12) return null;
  const offCenter=horizontal(nose,[(a[0]+b[0])*.5,(a[1]+b[1])*.5])/span;
  const center=[top[0]-hy*faceHeight*.50,top[1]+hx*faceHeight*.50];
  const eyeLevel=(vertical(a)+vertical(b))/faceHeight-1;
  const lipLevel=(vertical(lip1)+vertical(lip2))/faceHeight-1;
  return {x:center[0]/width,y:center[1]/height,angle,
    hatX:(top[0]+hx*offCenter*span*.19)/width,hatY:(top[1]+hy*offCenter*span*.19)/height,
    width:span,height:faceHeight,eyes:eyeLevel,mouth:lipLevel,
    strength:1-round((Math.abs(offCenter)-.13)*3.7,0,.72)};
}

function makeHat() {
  const sprite=document.createElement('canvas');
  sprite.width=350;sprite.height=241;
  const c=sprite.getContext('2d');
  c.translate(171,181);
  const velvet=c.createLinearGradient(-114,-136,108,-16);
  velvet.addColorStop(0,'#44101f');velvet.addColorStop(.37,'#ac2b42');
  velvet.addColorStop(.68,'#ca4a4e');velvet.addColorStop(1,'#631226');
  c.beginPath();c.moveTo(-124,-1);c.bezierCurveTo(-103,-56,-71,-93,-27,-130);
  c.bezierCurveTo(8,-159,41,-155,79,-139);c.bezierCurveTo(109,-128,125,-107,146,-91);
  c.bezierCurveTo(103,-99,69,-95,39,-105);c.bezierCurveTo(69,-56,90,-22,118,2);c.closePath();
  c.fillStyle=velvet;c.fill();
  c.strokeStyle='#ffad8573';c.lineWidth=1.5;c.stroke();
  c.beginPath();c.moveTo(38,-107);c.bezierCurveTo(12,-92,8,-73,14,-57);
  c.strokeStyle='#5a15297f';c.lineWidth=3;c.stroke();

  const fur=c.createLinearGradient(0,-14,0,38);
  fur.addColorStop(0,'#fff7df');fur.addColorStop(.40,'#fffaed');fur.addColorStop(1,'#c4a889');
  c.fillStyle=fur;c.beginPath();c.moveTo(-122,-3);
  c.bezierCurveTo(-71,-27,54,-27,119,-2);c.bezierCurveTo(133,6,131,29,114,32);
  c.bezierCurveTo(45,17,-45,17,-117,35);c.bezierCurveTo(-137,33,-142,4,-122,-3);c.fill();
  for(let i=0;i<145;i++){
    const u=(i*37%149)/149;
    const x=-123+247*u,y=-14+27*(u-.5)**2*2+(i*67%19);
    c.fillStyle=i%3?'#fff9ed88':'#bc9b6d35';
    c.beginPath();c.ellipse(x,y,1+i%3,.9+i%2,0,0,Math.PI*2);c.fill();
  }
  const pom=c.createRadialGradient(137,-95,2,145,-88,24);
  pom.addColorStop(0,'#fffef2');pom.addColorStop(.69,'#f2dfc3');pom.addColorStop(1,'#c7a888');
  c.fillStyle=pom;c.beginPath();c.arc(144,-88,20.5,0,Math.PI*2);c.fill();
  return sprite;
}

export function createSelfiePreview(video,filtered,hat,box,{compact,testMode}) {
  const ctx=hat.getContext('2d');
  const hatSprite=makeHat();
  const sample=document.createElement('canvas');
  const sampleContext=sample.getContext('2d',{alpha:false});
  let paintVideo,paintAttempted=false,worker,detector,startTimer,ready=false,busy=false,activeStream;
  let pose,target,lastFace=0,lastVideo=-1,lastPaint=0,nextSample=0,fade=0,faceMs=0;
  let lastDraw=0,slowFrames=0,generation=0;

  function stop() {
    generation++;
    clearTimeout(startTimer);
    worker?.terminate();
    detector?.close();
    detector=null;
    worker=null;ready=busy=false;
    activeStream=null;pose=target=null;fade=0;faceMs=0;lastVideo=-1;nextSample=0;
    filtered.hidden=true;
    ctx.clearRect(0,0,hat.width,hat.height);
  }
  addEventListener('pagehide',stop);
  filtered.addEventListener('webglcontextlost',()=>{paintVideo=null;filtered.hidden=true;});
  function record(points,ms) {
    busy=false;faceMs=ms;
    const next=facePose(points,filtered.width,filtered.height);
    if(next){
      if(!target||Math.hypot(next.x-target.x,next.y-target.y)>.28)pose=null;
      target=next;lastFace=performance.now();
    }
    if(testMode){box.dataset.faceMs=String(Math.round(faceMs));box.dataset.faceTracked=String(!!next);}
  }
  async function startFallback(token) {
    clearTimeout(startTimer);
    worker?.terminate();worker=null;ready=busy=false;
    try{
      const {FilesetResolver,FaceLandmarker}=await import(new URL('vision_bundle.mjs',engine).href);
      const vision=await FilesetResolver.forVisionTasks(new URL('wasm',engine).href);
      if(token!==generation)return;
      const candidate=await FaceLandmarker.createFromOptions(vision,{
        canvas:document.createElement('canvas'),
        baseOptions:{modelAssetPath:new URL('face_landmarker.task',engine).href,delegate:'CPU'},
        runningMode:'VIDEO',numFaces:1,minFaceDetectionConfidence:.55,minFacePresenceConfidence:.58,minTrackingConfidence:.6
      });
      if(token!==generation){candidate.close();return;}
      detector=candidate;ready=true;
      if(testMode)box.dataset.faceEngine='fallback';
    }catch(error){if(testMode&&token===generation)box.dataset.faceError=String(error);}
  }
  function start(stream) {
    activeStream=stream;
    const token=generation;
    if(!globalThis.Worker||!globalThis.OffscreenCanvas||!globalThis.createImageBitmap){
      startFallback(token);return;
    }
    try {
      worker=new Worker(new URL('./selfie-worker.js',import.meta.url));
      worker.onmessage=({data})=>{
        if(token!==generation)return;
        if(data.type==='ready'){
          clearTimeout(startTimer);ready=true;
          if(testMode)box.dataset.faceEngine='worker';
        }
        else if(data.type==='failed'){
          if(testMode) box.dataset.faceError=data.reason;
          startFallback(token);
        }else if(data.type==='result'){
          clearTimeout(startTimer);
          record(data.points,data.ms);
        }
      };
      worker.onerror=event=>{
        if(token!==generation)return;
        if(testMode)box.dataset.faceError=event.message;
        startFallback(token);
      };
      startTimer=setTimeout(()=>startFallback(token),4800);
      worker.postMessage({type:'start'});
    }catch{startFallback(token);}
  }
  async function send(now) {
    busy=true;
    const token=generation;
    const seconds=video.currentTime;
    lastVideo=seconds;
    const interval=detector?(slowFrames>9?260:125):(slowFrames>9?195:compact?124:82);
    nextSample=now+interval+Math.min(280,faceMs*(detector?2:.7));
    const w=compact?240:320;
    const h=Math.max(1,Math.round(w*video.videoHeight/video.videoWidth));
    if(sample.width!==w||sample.height!==h){sample.width=w;sample.height=h;}
    try{
      sampleContext.drawImage(video,0,0,sample.width,sample.height);
      if(detector){
        const run=()=>{
          if(token!==generation||!detector)return;
          try{
            const start=performance.now();
            const points=detector.detectForVideo(sample,now).faceLandmarks[0];
            record(points?landmarkIds.map(i=>[points[i].x,points[i].y]):null,performance.now()-start);
          }catch(error){
            if(testMode)box.dataset.faceError=String(error);
            detector.close();detector=null;ready=busy=false;
          }
        };
        if(globalThis.requestIdleCallback)requestIdleCallback(run);
        else setTimeout(run,0);
        return;
      }
      const bitmap=await createImageBitmap(sample);
      if(token!==generation||!worker){bitmap.close();return;}
      startTimer=setTimeout(()=>startFallback(token),2600);
      worker.postMessage({type:'frame',bitmap,time:now},[bitmap]);
    }catch{if(token===generation) busy=false;}
  }

  function update(now,frameTime) {
    const stream=video.srcObject||(testMode?video.currentSrc:null);
    if(box.hidden||!stream) {
      if(activeStream)stop();
      return;
    }
    if(video.readyState<2)return;
    if(stream!==activeStream){if(activeStream)stop();start(stream);}
    slowFrames=round(slowFrames+(frameTime>39?1:-.42),0,23);
    if(now-lastDraw<29&&!document.hidden)return;
    const dt=Math.min(.08,(now-(lastDraw||now))/1000);lastDraw=now;
    if(document.hidden)return;
    const width=Math.max(1,Math.min(420,Math.round(box.clientWidth*Math.min(devicePixelRatio,1.55))));
    const height=Math.max(1,Math.round(width*box.clientHeight/Math.max(1,box.clientWidth)));
    if(hat.width!==width||hat.height!==height){
      hat.width=filtered.width=width;hat.height=filtered.height=height;
      pose=target=null;fade=0;
    }
    if(ready&&!busy&&now>=nextSample&&lastVideo!==video.currentTime)send(now);
    const visible=!!target&&now-lastFace<Math.max(335,Math.min(830,300+faceMs*1.8));
    fade+=(Number(visible)-fade)*rate(dt,visible?13:9);
    ctx.clearRect(0,0,width,height);
    if(!visible&&fade<.019){filtered.hidden=true;return;}
    if(!pose)pose={...target};
    if(visible) for(const key of Object.keys(target)){
      const delta=key==='angle'?Math.atan2(Math.sin(target[key]-pose[key]),Math.cos(target[key]-pose[key])):target[key]-pose[key];
      pose[key]+=delta*rate(dt,key==='angle'?13:16);
    }
    if(!paintAttempted){
      paintAttempted=true;
      try{paintVideo=videoEffect(filtered);}catch{}
    }
    const mayDraw=slowFrames<11||now-(lastPaint||0)>51;
    if(paintVideo&&mayDraw){
      try{
        paintVideo(video,pose,fade*pose.strength);
        filtered.hidden=false;lastPaint=now;
      }catch{filtered.hidden=true;paintVideo=null;}
    }

    const size=pose.width/258*1.11;
    ctx.save();ctx.globalAlpha=fade;
    ctx.translate(pose.hatX*width,pose.hatY*height);
    ctx.rotate(pose.angle);
    ctx.scale(size,size);
    ctx.drawImage(hatSprite,-171,-181);
    ctx.restore();
    for(let i=0;i<3;i++){
      const phase=now*.0007+i*2.3;
      const x=width*(i===1?.86:.12+i*.079),y=height*(.23+i*.22+Math.sin(phase)*.028);
      ctx.beginPath();ctx.arc(x,y,width*(.0027+i*.0005),0,Math.PI*2);
      ctx.fillStyle='rgba(255,228,178,'+fade*(.17+.12*Math.sin(phase)) +')';ctx.fill();
    }
    if(testMode)box.dataset.hat=JSON.stringify([pose.hatX,pose.hatY,size,pose.angle]);
  }
  return {update};
}
