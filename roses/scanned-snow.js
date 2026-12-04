import * as T from 'three';

const GRID = 176;
const clamp = T.MathUtils.clamp;
const colorSnow = new T.Color(0xf9f3f7);

function randomSequence(seed) {
  return () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296);
}

function noise(x, z) {
  function hash(a, b) {
    let v = (Math.imul(a, 0x45d9f3b) ^ Math.imul(b, 0x27d4eb2d)) | 0;
    v = Math.imul(v ^ (v >>> 13), 0x5bd1e995);
    return ((v ^ (v >>> 15)) >>> 0) / 4294967296;
  }
  const i = Math.floor(x);
  const j = Math.floor(z);
  let tx = x - i;
  let tz = z - j;
  tx *= tx * (3 - 2 * tx);
  tz *= tz * (3 - 2 * tz);
  return T.MathUtils.lerp(T.MathUtils.lerp(hash(i,j),hash(i+1,j),tx),
    T.MathUtils.lerp(hash(i,j+1),hash(i+1,j+1),tx),tz);
}

export function texturePixels(texture) {
  const image = texture.image;
  const aspect = Math.min(1,768/Math.max(image.width,image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1,Math.round(image.width*aspect));
  canvas.height = Math.max(1,Math.round(image.height*aspect));
  const ctx = canvas.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  return ctx.getImageData(0,0,canvas.width,canvas.height);
}

// Project the actual rose triangles downward, keeping the topmost surface in each cell.
// Raised snow then follows the scanned petals even as the camera circles the rose.
function surfaceMap(mesh) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const index = g.index;
  const colors = g.attributes.color;
  const texture = mesh.material.map;
  texture?.updateMatrix();
  const image = texture?texturePixels(texture):null;
  const points = new Float32Array(pos.count*3);
  const box = new T.Box3();
  const p = new T.Vector3();
  for(let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).applyMatrix4(mesh.matrixWorld);
    box.expandByPoint(p);
    p.toArray(points,i*3);
  }
  const x0=box.min.x, z0=box.min.z;
  const step=Math.max(box.max.x-x0,box.max.z-z0)/GRID;
  const field = new Array(GRID*GRID);
  const tex = new T.Vector2();
  const count = index?.count ?? pos.count;
  for(let i=0;i<count;i+=3) {
    const ia=index ? index.getX(i) : i;
    const ib=index ? index.getX(i+1) : i+1;
    const ic=index ? index.getX(i+2) : i+2;
    const a=3*ia,b=3*ib,c=3*ic;
    const ax=points[a], az=points[a+2];
    const bx=points[b]-ax,bz=points[b+2]-az;
    const cx=points[c]-ax,cz=points[c+2]-az;
    const det=bx*cz-bz*cx;
    if(Math.abs(det)<1e-8) continue;
    const minX=clamp(Math.floor((ax+Math.min(0,bx,cx)-x0)/step),0,GRID-1);
    const maxX=clamp(Math.floor((ax+Math.max(0,bx,cx)-x0)/step),0,GRID-1);
    const minZ=clamp(Math.floor((az+Math.min(0,bz,cz)-z0)/step),0,GRID-1);
    const maxZ=clamp(Math.floor((az+Math.max(0,bz,cz)-z0)/step),0,GRID-1);
    const by=points[b+1]-points[a+1], cy=points[c+1]-points[a+1];
    const norm=new T.Vector3(by*cz-bz*cy,-det,bx*cy-by*cx).normalize();
    if(norm.y<0) norm.negate();
    for(let iz=minZ;iz<=maxZ;iz++) {
      const z=z0+(iz+.5)*step;
      for(let ix=minX;ix<=maxX;ix++) {
        const x=x0+(ix+.5)*step;
        const u=((x-ax)*cz-(z-az)*cx)/det;
        const v=(bx*(z-az)-bz*(x-ax))/det;
        if(u<0||v<0||u+v>1) continue;
        const y=points[a+1]+u*by+v*cy;
        const k=iz*GRID+ix;
        if(field[k] && field[k].y>=y) continue;
        let red;
        if(image) {
          tex.set(uv.getX(ia)+u*(uv.getX(ib)-uv.getX(ia))+v*(uv.getX(ic)-uv.getX(ia)),
            uv.getY(ia)+u*(uv.getY(ib)-uv.getY(ia))+v*(uv.getY(ic)-uv.getY(ia)));
          texture.transformUv(tex);
          const px=clamp(Math.floor(tex.x*image.width),0,image.width-1);
          const py=clamp(Math.floor(tex.y*image.height),0,image.height-1);
          const kTex=(py*image.width+px)*4;
          const r=image.data[kTex], green=image.data[kTex+1], blue=image.data[kTex+2];
          red=r>44 && r>green*1.23+10 && blue<r*.91;
        } else {
          const r=colors.getX(ia)*(1-u-v)+colors.getX(ib)*u+colors.getX(ic)*v;
          const green=colors.getY(ia)*(1-u-v)+colors.getY(ib)*u+colors.getY(ic)*v;
          red=r>.055 && r>green*1.56;
        }
        field[k]={x,y,z,ix,iz,norm,red};
      }
    }
  }
  return {field,step};
}

function buildBatch(entries, geometry, transform) {
  const material=new T.MeshStandardMaterial({color:0xffffff,roughness:.94});
  const batch=new T.InstancedMesh(geometry,material,entries.length);
  const random=randomSequence(1067);
  const point = new T.Object3D();
  const up = new T.Vector3(0,1,0);
  entries.forEach(({cell,x,y,z,size,thickness},i)=>{
    point.position.set(x,y,z);
    point.quaternion.setFromUnitVectors(up,cell.norm);
    point.rotateY(random()*Math.PI*2);
    point.scale.set(size,thickness,size*(.69+.37*random()));
    point.updateMatrix();
    batch.setMatrixAt(i,point.matrix.premultiply(transform));
    batch.setColorAt(i,colorSnow.clone().multiplyScalar(.80+random()*.19));
  });
  return batch;
}

export function makeRoseSnow(model) {
  model.updateWorldMatrix(true,true);
  let mesh;
  model.traverse(node=>{
    if(node.isMesh && (node.material.map && node.geometry.attributes.uv || node.geometry.attributes.color)) mesh ??= node;
  });
  if(!mesh) throw new Error('未找到可覆雪的花瓣表面');
  const {field,step}=surfaceMap(mesh);
  const flower = field.filter(cell=>cell.red);
  if(flower.length<60) throw new Error('花冠表面样本不足');
  const bounds = new T.Box3();
  const point = new T.Vector3();
  for(const cell of flower) bounds.expandByPoint(point.set(cell.x,cell.y,cell.z));
  const center=bounds.getCenter(new T.Vector3());
  const radii=bounds.getSize(new T.Vector3()).multiplyScalar(.5);
  const random=randomSequence(73417);
  const mounds=[], grains=[];
  for(const cell of field) {
    if(!cell||cell.norm.y<.32) continue;
    const radial=Math.hypot((cell.x-center.x)/radii.x,(cell.z-center.z)/radii.z);
    if(cell.red && radial<.46) continue;
    const across=noise(cell.x*6.6+19,cell.z*6.6-27);
    const detail=noise(cell.x*38-11,cell.z*38+52);
    const lip=cell.red && [[-2,0],[2,0],[0,-2],[0,2]].some(([dx,dz])=>{
      const ix=cell.ix+dx,iz=cell.iz+dz;
      if(ix<0||iz<0||ix>=GRID||iz>=GRID) return true;
      const near=field[iz*GRID+ix];
      return !near?.red || (cell.y-near.y)>step*2.8;
    });
    const petalSnow = cell.red && cell.norm.y>.36 && across*.69+detail*.31>
      (lip?.49:.73);
    const leafSnow = !cell.red && radial>.98 && cell.norm.y>.56 && across>.71 && detail>.48;
    const density = random();
    if(!petalSnow && !leafSnow) {
      if(cell.red && lip && across>.50 && density<.12) {
        const size=step*(.19+.37*random());
        grains.push({cell,x:cell.x,y:cell.y+size*.65,z:cell.z,size,thickness:size*.84});
      }
      continue;
    }
    if(density>.31) {
      const size=step*(.62+random()*.84);
      mounds.push({cell,x:cell.x,y:cell.y+size*.19,z:cell.z,size,thickness:size*(.39+random()*.15)});
    }
    const size=step*(.20+random()*.49);
    const x=cell.x+(random()-.5)*step*.91;
    const z=cell.z+(random()-.5)*step*.91;
    const localY=cell.y-(cell.norm.x*(x-cell.x)+cell.norm.z*(z-cell.z))/cell.norm.y;
    grains.push({cell,x,y:localY+size*(.45+random()*.60),z,size,thickness:size*(.65+random()*.28)});
  }
  const layer=new T.Group();
  const transform=model.matrixWorld.clone().invert();
  layer.add(buildBatch(mounds,new T.IcosahedronGeometry(1,1),transform));
  layer.add(buildBatch(grains,new T.IcosahedronGeometry(1,0),transform));
  return {layer,center,counts:{mounds:mounds.length,grains:grains.length}};
}
