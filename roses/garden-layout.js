// Stable, irregular groups of rooted roses outside the central clearing.
export function plantGarden(group, plantStems, {ground, clearing, compact}) {
  let seed=102637;
  function random(){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  }
  const viewZ=30.85;
  const minRadius=clearing+1.02;
  const roots=new Map();
  function add(stems,x,z,spacing,accent=0){
    const radius=Math.hypot(x,z);
    if(radius<minRadius)return;
    const cellX=Math.floor(x),cellZ=Math.floor(z);
    const key=(x,z)=>x+','+z;
    for(let ix=cellX-1;ix<=cellX+1;ix++)for(let iz=cellZ-1;iz<=cellZ+1;iz++){
      if(roots.get(key(ix,iz))?.some(root=>(root.x-x)**2+(root.z-z)**2<spacing**2))return;
    }
    const distance=Math.hypot(x*.66,(viewZ-z)*.88);
    const foreground=Math.max(0,1-distance/31);
    const bud=random()<.36;
    const variant=bud?6+Math.floor(random()*3):Math.floor(random()*6);
    const stature=[1.10,1.15,.77,.98,1.02,1.05,.78,1.02,.90][variant];
    const height=(.77+foreground*.98+random()*(.58+foreground*1.83))*stature+accent;
    const facing=Math.atan2(-x,viewZ-z);
    const turn=facing+(random()-.5)*1.68;
    const light=.74+foreground*.32+random()*.28+.17*Math.exp(-(((radius-minRadius)/4)**2));
    const plant={x,y:ground-.12,z,height,turn,light,variant,lean:(random()-.5)*.25};
    stems.push(plant);
    const cell=key(cellX,cellZ);
    if(!roots.has(cell))roots.set(cell,[]);
    roots.get(cell).push(plant);
  }

  const near=[];
  for(const [cx,cz] of [[-9,19],[-6,16.8],[-12.8,16.1],[8.5,19.4],[5.1,16.2],[12.5,15.4],[-2.6,17.8],[2.4,18.4]]){
    for(let i=0;i<7;i++){
      const x=cx+(random()-.5)*3.15,z=cz+(random()-.5)*2.2;
      add(near,x,z,.53,i<3?.64+random()*.57:0);
    }
  }
  plantStems(group,near);

  for(let tx=-5;tx<=5;tx++)for(let tz=-5;tz<=5;tz++){
    const stems=[];
    const tileRadius=Math.hypot(tx*9,tz*9);
    const central=Math.max(0,1-Math.max(0,tileRadius-minRadius)/38);
    const clusters=Math.round((compact?5:8)+central*(compact?7:11));
    for(let j=0;j<clusters;j++){
      const cx=(tx+random()-.5)*9,cz=(tz+random()-.5)*9;
      const spread=1.35+random()*1.57;
      const count=(compact?2:3)+Math.floor(random()*(compact?4:5));
      const axis=random()*Math.PI;
      for(let k=0;k<count;k++){
        const angle=random()*Math.PI*2;
        const offset=Math.sqrt(random())*spread;
        const s=Math.cos(angle)*offset,t=Math.sin(angle)*offset*.63;
        add(stems,cx+s*Math.cos(axis)-t*Math.sin(axis),cz+s*Math.sin(axis)+t*Math.cos(axis),.42);
      }
    }
    plantStems(group,stems);
  }

  // A few loose clusters soften the border of the snow without drawing an even ring.
  const border=[];
  const clusterCount=compact?29:46;
  for(let i=0;i<clusterCount;i++){
    const theta=(i+random()*.9)*Math.PI*2/clusterCount;
    const radius=minRadius+.12+random()*3.15;
    const count=(compact?4:5)+Math.floor(random()*4);
    for(let j=0;j<count;j++){
      add(border,Math.sin(theta)*radius+(random()-.5)*2.45,Math.cos(theta)*radius+(random()-.5)*2.05,.44);
    }
  }
  plantStems(group,border);
}
