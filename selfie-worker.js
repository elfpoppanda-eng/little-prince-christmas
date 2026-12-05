/* Classic worker so MediaPipe can load its WASM glue with importScripts. */
const engine=new URL('./selfie-engine/',self.location.href);
const landmarkIds=[10,33,263,234,454,152,1,61,291];
let detector;
let last=-1;

self.onmessage=async ({data})=>{
  if(data.type==='start'){
    try{
      const {FilesetResolver,FaceLandmarker}=await import(new URL('vision_bundle.mjs',engine).href);
      const vision=await FilesetResolver.forVisionTasks(new URL('wasm',engine).href);
      detector=await FaceLandmarker.createFromOptions(vision,{
        canvas:new OffscreenCanvas(1,1),
        baseOptions:{modelAssetPath:new URL('face_landmarker.task',engine).href,delegate:'CPU'},runningMode:'VIDEO',numFaces:1,
        minFaceDetectionConfidence:.55,minFacePresenceConfidence:.58,minTrackingConfidence:.6
      });
      self.postMessage({type:'ready'});
    }catch(error){self.postMessage({type:'failed',reason:String(error)});}
    return;
  }
  if(data.type!=='frame') return;
  try {
    if(!detector)return;
    const timestamp=Math.max(data.time,last+1);
    last=timestamp;
    const t=performance.now();
    const landmarks=detector.detectForVideo(data.bitmap,timestamp).faceLandmarks[0];
    const points=landmarks?landmarkIds.map(id=>[landmarks[id].x,landmarks[id].y]):null;
    self.postMessage({type:'result',points,ms:performance.now()-t});
  }catch(error){self.postMessage({type:'failed',reason:String(error)});}
  finally{data.bitmap.close();}
};
