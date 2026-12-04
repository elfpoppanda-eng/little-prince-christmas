import { GLTFLoader } from './loaders/GLTFLoader.js';
import { mergeGeometries } from './utils/BufferGeometryUtils.js';
import { makeRoseSnow, texturePixels } from './scanned-snow.js?dense';

const tiers = ['near','middle','far','horizon'];
const modelNames = ['rose','papa_meilland_rose'];
const modelPath = name => new URL('./scanned-models/'+name, import.meta.url).href;

async function binary(name) {
  const response = await fetch(modelPath(name));
  if (!response.ok) throw new Error('花型细节文件读取失败');
  return response.arrayBuffer();
}

function snowGeometry(T, overlay, limit, spread) {
  const parts=[];
  const pebble=limit>120?new T.IcosahedronGeometry(1,0):new T.OctahedronGeometry(1,0);
  const matrix=new T.Matrix4(),padding=new T.Matrix4().makeScale(spread,1,spread);
  for(const mesh of overlay.children) {
    const interval=Math.max(1,Math.ceil(mesh.count/limit));
    for(let i=0;i<mesh.count;i+=interval) {
      mesh.getMatrixAt(i,matrix);
      const grain=pebble.clone().applyMatrix4(matrix.multiply(padding));
      parts.push(grain);
    }
  }
  const merged=parts.length?mergeGeometries(parts):null;
  for(const part of parts) part.dispose();
  pebble.dispose();
  return merged;
}

function bakeDistantColors(T,geometry,texture,tint) {
  const image=texturePixels(texture);
  const uv=geometry.attributes.uv;
  const rgb=new Uint8Array(uv.count*3);
  const point=new T.Vector2(), shade=new T.Color();
  const used=new Set(geometry.index.array);
  for(const i of used) {
    texture.transformUv(point.fromBufferAttribute(uv,i));
    const x=T.MathUtils.clamp(Math.floor(point.x*image.width),0,image.width-1);
    const y=T.MathUtils.clamp(Math.floor(point.y*image.height),0,image.height-1);
    const sample=(y*image.width+x)*4;
    shade.setRGB(image.data[sample]/255,image.data[sample+1]/255,image.data[sample+2]/255,T.SRGBColorSpace);
    shade.multiply(tint);
    rgb.set([Math.round(shade.r*255),Math.round(shade.g*255),Math.round(shade.b*255)],i*3);
  }
  geometry.setAttribute('color',new T.BufferAttribute(rgb,3,true));
  geometry.deleteAttribute('uv');
}

async function loadVariety(T, loader, name) {
  const [gltf,...levels] = await Promise.all([
    loader.loadAsync(modelPath(name+'.glb')),
    ...tiers.map(async tier=>Promise.all([
      binary(name+'-'+tier+'.bin'),
      tier==='near'?null:binary(name+'-'+tier+'-positions.bin'),
    ])),
  ]);
  const source=gltf.scene;
  const bounds=new T.Box3().setFromObject(source);
  const mid=bounds.getCenter(new T.Vector3());
  const factor=1/(bounds.max.y-bounds.min.y);
  const group=new T.Group();
  group.add(source);
  source.scale.multiplyScalar(factor);
  source.position.sub(mid).multiplyScalar(factor);
  source.position.y+=.5;
  group.updateMatrixWorld(true);
  let mesh;
  group.traverse(node=>{if(node.isMesh) mesh??=node});
  if(!mesh) throw new Error('没有可用的玫瑰模型');
  const snow=makeRoseSnow(group);
  const material=mesh.material.clone();
  material.color.set(name==='rose'?0xf0c4c4:0xe6c7bd);
  material.toneMapped=false;
  material.side=T.DoubleSide;
  const geometries=levels.map(([index,positions],tier)=>{
    const g=mesh.geometry.clone();
    for(const key of ['uv1','uv2','tangent']) g.deleteAttribute(key);
    if(positions) g.setAttribute('position',new T.BufferAttribute(new Float32Array(positions),3));
    g.setIndex(new T.BufferAttribute(new Uint32Array(index),1));
    g.applyMatrix4(mesh.matrixWorld);
    if(tier>=2) bakeDistantColors(T,g,material.map,material.color);
    g.computeBoundingSphere();
    return g;
  });
  const snowLevels=makeSnowLevels(T,snow);
  mesh.geometry.dispose();
  mesh.material.dispose();
  const subdued=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  return {materials:[material,material,subdued,subdued],geometries,snowLevels};
}

function makeSnowLevels(T,snow) {
  const levels=[
    snowGeometry(T,snow.layer,76,2.42),
    snowGeometry(T,snow.layer,21,3.65),
    snowGeometry(T,snow.layer,3,5.45),
    snowGeometry(T,snow.layer,1,6.15),
  ];
  for(const mesh of snow.layer.children){
    mesh.geometry.dispose();
    mesh.material.dispose();
    mesh.dispose();
  }
  return levels;
}

async function loadPiano(T) {
  const geometries=await Promise.all(tiers.map(async tier=>{
    const data=await binary('piano_rose-'+tier+'.mesh');
    const header=new Uint32Array(data,0,2);
    const vertices=header[0]*3;
    if(data.byteLength!==8+vertices*12+header[1]*4) throw new Error('Piano Rose 网格读取失败');
    const g=new T.BufferGeometry();
    for(const [i,key] of ['position','normal','color'].entries()){
      g.setAttribute(key,new T.BufferAttribute(new Float32Array(data,8+i*vertices*4,vertices),3));
    }
    g.setIndex(new T.BufferAttribute(new Uint32Array(data,8+vertices*12,header[1]),1));
    return g;
  }));
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  const snowGroup=new T.Group();
  snowGroup.add(new T.Mesh(geometries[0],material));
  const snowLevels=makeSnowLevels(T,makeRoseSnow(snowGroup));
  return {materials:tiers.map(()=>material),geometries,snowLevels};
}

export async function growScannedGarden(T, group, plants, compact) {
  const loader=new GLTFLoader();
  const varieties=await Promise.all([...modelNames.map(name=>loadVariety(T,loader,name)),loadPiano(T)]);
  const snowMaterial=new T.MeshBasicMaterial({color:0xe2d7dd,toneMapped:false});
  const random=seed=>{
    const value=Math.sin(seed*42.113)*43758.5453;
    return value-Math.floor(value);
  };
  const transform=new T.Object3D(), color=new T.Color();
  const field=[];
  const distributions=[0,0,0];
  for(const [i,p] of plants.entries()) {
    const distance=Math.hypot(p.x*.90,p.z-28.5);
    const keep=distance<27 ? (compact?.88:1) : (compact?.43:.62);
    if(!p.fill && random(i+465)>keep) continue;
    const mix=random(i+361);
    const kind=mix<.53?0:mix<.81?1:2;
    const size=p.height*(.80+.42*random(i+12));
    const width=size*(.87+.36*random(i+5))*(kind===2?1.32:1);
    transform.position.set(p.x,p.y+.045,p.z);
    transform.rotation.set((random(i+44)-.5)*.19,p.turn+(random(i+36)-.5)*1.4,p.lean);
    transform.scale.set(width,size,width);
    transform.updateMatrix();
    const tint=(.62+.34*random(i+70))*(.89+.105*Math.min(1,p.light));
    field.push({
      kind,matrix:transform.matrix.clone(),size,
      center:new T.Vector3(p.x,p.y+size*.56,p.z),
      bloom:new T.Vector3(p.x,p.y+size*.86,p.z),
      flowerColor:new T.Color().setRGB(tint,tint*.90,tint*.92),
      snowColor:new T.Color().setRGB(tint*.98,tint*.93,tint),
    });
    distributions[kind]++;
  }

  function makeBatch(geometry,material,capacity) {
    const batch=new T.InstancedMesh(geometry,material,capacity);
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    batch.count=0;
    batch.frustumCulled=false;
    batch.castShadow=false;
    batch.raycast=()=>{};
    group.add(batch);
    return batch;
  }
  function faceCount(g) {
    return (g.index?.count ?? g.attributes.position.count)/3;
  }
  const pools=varieties.map((model,kind)=>tiers.map((_,tier)=>{
    const geometry=model.geometries[tier], snow=model.snowLevels[tier];
    const capacity=distributions[kind];
    return {flowers:makeBatch(geometry,model.materials[tier],capacity),snow:makeBatch(snow,snowMaterial,capacity),
      cost:faceCount(geometry)+faceCount(snow)};
  }));
  const position=new T.Vector3(), previous=new T.Vector3(Infinity,0,0);
  const facing=new T.Vector3(), previousFacing=new T.Vector3();
  const projected=new T.Vector3(), sphere=new T.Sphere();
  const frustum=new T.Frustum(), pv=new T.Matrix4(), inverseGarden=new T.Matrix4();
  const viewport={width:0,height:0};
  const stats={count:field.length,rose:distributions[0],papa:distributions[1],piano:distributions[2]};
  let previousZoom=0, lastUpdate=-Infinity;
  const qa=new URLSearchParams(location.search).has('garden-qa');

  function fillBatch(pool,item) {
    const index=pool.flowers.count++;
    pool.snow.count++;
    pool.flowers.setMatrixAt(index,item.matrix);
    pool.snow.setMatrixAt(index,item.matrix);
    pool.flowers.setColorAt(index,item.flowerColor);
    pool.snow.setColorAt(index,item.snowColor);
  }
  function update(camera,size) {
    const now=performance.now();
    if(now-lastUpdate<135) return;
    group.updateWorldMatrix(true,false);
    inverseGarden.copy(group.matrixWorld).invert();
    camera.getWorldPosition(position).applyMatrix4(inverseGarden);
    camera.getWorldDirection(facing).transformDirection(inverseGarden);
    if(position.distanceToSquared(previous)<.16 && facing.dot(previousFacing)>.999 &&
      size.width===viewport.width && size.height===viewport.height && camera.zoom===previousZoom) return;
    lastUpdate=now;
    previous.copy(position);
    previousFacing.copy(facing);
    previousZoom=camera.zoom;
    viewport.width=size.width;
    viewport.height=size.height;
    frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).multiply(group.matrixWorld));

    const visible=[];
    for(const item of field) {
      sphere.set(item.center,item.size*.86);
      if(!frustum.intersectsSphere(sphere)) continue;
      projected.copy(item.bloom).applyMatrix4(pv);
      const distance=Math.max(.8,item.bloom.distanceTo(position));
      const radius=item.size*size.height/(distance*1.3);
      const margin=Math.max(Math.abs(projected.x)-1,Math.abs(projected.y)-1,0);
      visible.push({item,priority:radius/(1+margin*16),radius,level:3});
    }
    visible.sort((a,b)=>b.priority-a.priority);
    // Spend triangles on the largest flowers on screen first, regardless of orbit direction.
    // Small far-field flowers still use meshes from the same three source models.
    const budget=compact?540000:990000;
    let work=0, count=0, heroes=0, middle=0;
    for(const entry of visible) {
      const cost=pools[entry.item.kind][3].cost;
      if(work+cost>budget*.70) break;
      work+=cost;
      count++;
    }
    const active=visible.slice(0,count);
    let standard=0;
    // Reserve an intermediate mesh for visible rows before assigning the close-up budget.
    for(const entry of active) {
      if(entry.radius<(compact?32:30)) break;
      const choices=pools[entry.item.kind];
      const extra=choices[2].cost-choices[3].cost;
      if(work+extra>budget*.63) break;
      entry.level=2;
      work+=extra;
      standard++;
    }
    for(const entry of active) {
      if(entry.radius<(compact?28:30)) break;
      const choices=pools[entry.item.kind];
      const useHigh=entry.radius>(compact?52:60) && heroes<(compact?15:38);
      const useMiddle=entry.radius>(compact?30:35) && middle<(compact?64:127);
      if(!useHigh&&!useMiddle) continue;
      const level=useHigh?0:1;
      const extra=choices[level].cost-choices[entry.level].cost;
      if(work+extra>budget) continue;
      if(entry.level===2) standard--;
      entry.level=level;
      work+=extra;
      if(level===0) heroes++;
      else middle++;
    }
    for(const levels of pools) for(const pool of levels) {
      pool.flowers.count=0;
      pool.snow.count=0;
    }
    for(const {item,level} of active) fillBatch(pools[item.kind][level],item);
    for(const levels of pools) for(const pool of levels) for(const mesh of [pool.flowers,pool.snow]) {
      if(!mesh.count) continue;
      mesh.instanceMatrix.addUpdateRange(0,mesh.count*16);
      mesh.instanceColor.addUpdateRange(0,mesh.count*3);
      mesh.instanceMatrix.needsUpdate=true;
      mesh.instanceColor.needsUpdate=true;
    }
    if(qa) document.documentElement.dataset.roseGardenCulling=JSON.stringify({visible:count,heroes,middle,standard,triangles:work});
  }
  return {stats,update};
}
