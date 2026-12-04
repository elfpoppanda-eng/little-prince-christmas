const root='https://cdn.jsdelivr.net/npm/@mediapipe/hands@0.4.1675469240/';
let dependency;
function loadTracker() {
  if(!dependency) {
    dependency=new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src=root+'hands.js';
      script.onload=()=>resolve(window.Hands);
      script.onerror=()=>{script.remove();reject(new Error('手势组件加载失败'));};
      document.head.append(script);
    }).catch(error=>{dependency=null;throw error;});
  }
  return dependency;
}

export function createCamera(video,onPoints,onFailure) {
  let stream, tracker, timer, generation=0;
  function stop() {
    generation++;
    clearTimeout(timer);
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    video.srcObject=null;
  }
  async function start() {
    const request=++generation;
    const media=await navigator.mediaDevices.getUserMedia({
      audio:false,video:{facingMode:'user',width:{ideal:640},height:{ideal:480}}
    });
    if(request!==generation){media.getTracks().forEach(track=>track.stop());return false;}
    stream=media;
    try {
      video.srcObject=media;
      await video.play();
      const Hands=await loadTracker();
      if(request!==generation)return false;
      if(!tracker){
        tracker=new Hands({locateFile:file=>root+file});
        tracker.setOptions({maxNumHands:1,modelComplexity:0,minDetectionConfidence:.62,minTrackingConfidence:.62});
      }
      tracker.onResults(result=>{
        if(request===generation) onPoints(result.multiHandLandmarks?.[0]??null);
      });
      async function sample(){
        if(request!==generation)return;
        try {
          if(video.readyState>=2) await tracker.send({image:video});
          if(request===generation) timer=setTimeout(sample,48);
        } catch(error) {
          if(request===generation){stop();onFailure(error);}
        }
      }
      sample();
      return true;
    } catch(error) {
      if(request===generation) stop();
      throw error;
    }
  }
  addEventListener('pagehide',stop);
  return {start,stop,get active(){return !!stream;}};
}
