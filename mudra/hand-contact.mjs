import { crossingClassifier } from './contact-kind.mjs?v=1';
// The acceleration tree tracks the actual skinned triangle surfaces, not hand centers.
import { Box3, Matrix4, Triangle, Vector3 } from 'three';
import { MeshBVH, StaticGeometryGenerator } from 'https://cdn.jsdelivr.net/npm/three-mesh-bvh@0.9.8/build/index.module.js';

export function buildContactGate(left,right){
  const crosses=crossingClassifier();
  const identity=new Matrix4(),translation=new Matrix4(), shifted=new Box3(),delta=new Vector3();
  function track(rig){
    const meshes=[];
    rig.asset.traverse(obj=>{if(obj.isSkinnedMesh)meshes.push(obj)});
    if(!meshes.length)throw new Error('No skin mesh for hand contact checking');
    const generator=new StaticGeometryGenerator(meshes);
    generator.attributes=['position'];
    generator.useGroups=false;
    rig.root.updateMatrixWorld(true);
    for(const mesh of meshes)mesh.skeleton.update();
    const geometry=generator.generate();
    const tree=new MeshBVH(geometry,{indirect:true});
    // The bundled hand uses one skin mesh. Use the skin weights to identify
    // the actual crossing fingers, not whichever hand happens to be selected.
    const labels=[],digitVertices={};
    if(meshes.length===1){
      const mesh=meshes[0],index=mesh.geometry.index,si=mesh.geometry.attributes.skinIndex,sw=mesh.geometry.attributes.skinWeight;
      const joints={index:'index',middle:'middle',ring:'ring',pinky:'little',thumb:'thumb'};
      const names=mesh.skeleton.bones.map(b=>joints[b.name.split('_')[0]]||'palm');
      const slot=['getX','getY','getZ','getW'];
      if(si&&sw)for(let v=0;v<si.count;v++){
        const dominant=slot.reduce((a,b)=>sw[a](v)>sw[b](v)?a:b);
        const digit=names[si[dominant](v)]||'palm';
        if(digit!=='palm')(digitVertices[digit]||=[]).push(v);
      }
      if(index&&si&&sw)for(let t=0;t<index.count;t+=3){
        const sums={};
        for(let j=0;j<3;j++){
          const v=index.getX(t+j);
          for(const key of slot){
            const name=names[si[key](v)]||'palm';
            sums[name]=(sums[name]||0)+sw[key](v);
          }
        }
        labels[t/3]=Object.entries(sums).sort((a,b)=>b[1]-a[1])[0]?.[0]||'palm';
      }
    }
    return {rig,meshes,generator,geometry,tree,labels,digitVertices,box:new Box3(),signature:''};
  }
  const l=track(left),r=track(right);
  function refit(body,hand){
    const signature=JSON.stringify(hand);
    if(signature===body.signature)return;
    body.rig.root.updateMatrixWorld(true);
    for(const mesh of body.meshes)mesh.skeleton.update();
    body.generator.generate(body.geometry);
    body.tree.refit();
    body.tree.getBoundingBox(body.box);
    body.signature=signature;
  }
  function measure(pose,depth=false){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    if(!l.box.intersectsBox(r.box))return 0;
    let hits=0;
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b)=>{
      if(crosses(a,b))hits++;
      return hits>=(depth?1800:1);
    }});
    return hits;
  }
  function intersectsOffset(pose,[x,y,z]){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    delta.set(x,y,z);
    if(!l.box.intersectsBox(shifted.copy(r.box).translate(delta)))return false;
    return l.tree.bvhcast(r.tree,translation.makeTranslation(x,y,z),{
      intersectsTriangles:crosses
    });
  }
  function contactPairs(pose,thumbOnly=false){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    const pairs={};if(!l.box.intersectsBox(r.box))return pairs;
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b,i,j)=>{
      const left=l.labels[l.tree.resolveTriangleIndex(i)]||'palm';
      const right=r.labels[r.tree.resolveTriangleIndex(j)]||'palm';
      if((!thumbOnly||left==='thumb'||right==='thumb')&&crosses(a,b)){
        const k=left+':'+right;
        pairs[k]=(pairs[k]||0)+1;
      }
      return false;
    }});
    return pairs;
  }
  function samePairs(pose){
    const report={leftHand:{},rightHand:{}};
    for(const [key,body] of [['leftHand',l],['rightHand',r]]){
      refit(body,pose[key]);
      const pairs=report[key];
      // The bundled neutral skin has small self-intersections near its webbing.
      // This pass is scoped to overlapping folded digits, not static seams.
      const folded=new Set(Object.entries(pose[key].fingers)
        .filter(([,digit])=>digit.flex.reduce((a,b)=>a+b,0)>32)
        .map(([name])=>name));
      if(!folded.size)continue;
      body.tree.bvhcast(body.tree,identity,{intersectsTriangles:(a,b,ia,ib)=>{
        const i=body.tree.resolveTriangleIndex(ia),j=body.tree.resolveTriangleIndex(ib);
        if(i>=j)return false;
        const la=body.labels[i]||'palm',lb=body.labels[j]||'palm';
        if(la===lb||(!folded.has(la)&&!folded.has(lb)))return false;
        const va=face(body,i),vb=face(body,j);
        if(va.some(v=>vb.includes(v)))return false;
        if(crosses(a,b)){
          const k=[la,lb].sort().join(':');
          pairs[k]=(pairs[k]||0)+1;
        }
        return false;
      }});
    }
    return report;
  }
  function profile(pose){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    const counts={leftHand:{},rightHand:{}};
    if(!l.box.intersectsBox(r.box))return counts;
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b,i,j)=>{
      if(crosses(a,b))for(const [key,body,raw] of [['leftHand',l,i],['rightHand',r,j]]){
        const digit=body.labels[body.tree.resolveTriangleIndex(raw)]||'palm';
        counts[key][digit]=(counts[key][digit]||0)+1;
      }
      return false;
    }});
    return counts;
  }
  const bodyBySide={leftHand:l,rightHand:r};
  const geometryPoint=new Vector3(),normal=new Vector3(),diff=new Vector3(),weights=new Vector3();
  const tri=new Triangle(),close={};
  function face(body,index){
    const i=body.geometry.index,k=3*index;
    return [i.getX(k),i.getX(k+1),i.getX(k+2)];
  }
  function witnesses(pose){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    if(l.meshes.length!==1||r.meshes.length!==1||!l.box.intersectsBox(r.box))return [];
    const candidates=[new Map(),new Map()];
    const sides=['leftHand','rightHand'];
    const bodies=[l,r];
    l.tree.bvhcast(r.tree,identity,{intersectsTriangles:(a,b,i,j)=>{
      if(crosses(a,b))for(const [k,raw] of [[0,i],[1,j]]){
        const body=bodies[k],index=body.tree.resolveTriangleIndex(raw),digit=body.labels[index]||'palm';
        for(const v of face(body,index))if(!candidates[k].has(v))candidates[k].set(v,digit);
      }
      return false;
    }});
    const groups=new Map();
    for(const k of [0,1]){
      const body=bodies[k],other=bodies[1-k],list=[...candidates[k]];
      const step=Math.max(1,Math.floor(list.length/120));
      for(let i=0;i<list.length;i+=step){
        const [v,digit]=list[i];
        geometryPoint.fromBufferAttribute(body.geometry.attributes.position,v);
        const hit=other.tree.closestPointToPoint(geometryPoint,close,0,.095);
        if(!hit||hit.distance<=.0008||hit.faceIndex<0)continue;
        const ids=face(other,hit.faceIndex),p=other.geometry.attributes.position;
        tri.a.fromBufferAttribute(p,ids[0]);tri.b.fromBufferAttribute(p,ids[1]);tri.c.fromBufferAttribute(p,ids[2]);
        tri.getNormal(normal);
        diff.copy(hit.point).sub(geometryPoint);
        if(diff.dot(normal)<hit.distance*.26)continue; // only points behind the opponent's outgoing skin
        if(!tri.getBarycoord(hit.point,weights))continue;
        const targetDigit=other.labels[hit.faceIndex]||'palm';
        const key=k+':'+digit+':'+targetDigit;
        const group=groups.get(key)||[];group.push({
          a:{side:sides[k],digit,ids:[v],weights:[1]},
          b:{side:sides[1-k],digit:targetDigit,ids,weights:weights.toArray()},
          normal:diff.normalize().toArray(),depth:Math.min(.064,hit.distance)
        });groups.set(key,group);
      }
    }
    return [...groups.values()].flatMap(items=>{
      items.sort((a,b)=>b.depth-a.depth);
      return items.length>1?[items[0],items[Math.floor(items.length*.45)]]:items;
    }).sort((a,b)=>b.depth-a.depth).slice(0,36);
  }
  const vtx=new Vector3(),world=new Vector3();
  function anchorPositions(witnesses){
    for(const body of [l,r])body.rig.root.updateMatrixWorld(true);
    function sample(a){
      const mesh=bodyBySide[a.side].meshes[0];world.set(0,0,0);
      for(let i=0;i<a.ids.length;i++){
        mesh.getVertexPosition(a.ids[i],vtx).applyMatrix4(mesh.matrixWorld);
        world.addScaledVector(vtx,a.weights[i]);
      }
      return world.toArray();
    }
    return witnesses.map(({a,b})=>[sample(a),sample(b)]);
  }
  // A fitting preference only: project the visible lower silhouettes toward
  // the midplane. This never participates in collision classification.
  function projectedGap(pose,axis,up,origin,bands,individual=false){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    const left=bands.map(()=>Infinity),right=bands.map(()=>-Infinity);
    for(const [body,extreme,isLeft] of [[l,left,true],[r,right,false]]){
      const p=body.geometry.attributes.position,array=p.array;
      for(let i=0;i<array.length;i+=3){
        const x=array[i]-origin[0],y=array[i+1]-origin[1],z=array[i+2]-origin[2];
        const h=x*up[0]+y*up[1]+z*up[2],w=x*axis[0]+y*axis[1]+z*axis[2];
        for(let j=0;j<bands.length;j++){
          if(h<bands[j][0]||h>=bands[j][1])continue;
          extreme[j]=isLeft?Math.min(extreme[j],w):Math.max(extreme[j],w);
        }
      }
    }
    const separations=left.map((x,i)=>x-right[i]);
    if(individual)return separations.map(g=>Number.isFinite(g)?Math.max(0,g):null);
    const gaps=separations.filter(Number.isFinite);
    return gaps.length>=2?gaps.reduce((sum,g)=>sum+Math.max(g,0),0)/gaps.length:null;
  }
  // Measure the two facing strips of the actual skin at several levels of a
  // finger. Matching only the tips still permits a large A/V-shaped shaft gap.
  function digitGap(pose,digit,origin,along,across,length){
    refit(l,pose.leftHand);refit(r,pose.rightHand);
    const bands=[[.34,.54],[.54,.72],[.72,.88],[.88,1.08]];
    const samples=[[],[]].map(()=>bands.map(()=>[]));
    for(const [s,body] of [l,r].entries()){
      const positions=body.geometry.attributes.position.array;
      for(const v of body.digitVertices[digit]||[]){
        const i=v*3,x=positions[i]-origin[0],y=positions[i+1]-origin[1],z=positions[i+2]-origin[2];
        const alongFinger=(x*along[0]+y*along[1]+z*along[2])/length;
        const band=bands.findIndex(([a,b])=>alongFinger>=a&&alongFinger<b);
        if(band<0)continue;
        const score=(x*across[0]+y*across[1]+z*across[2])*(s===0?1:-1);
        const row=samples[s][band];
        if(row.length<9||score<row.at(-1).score){
          row.push({x,y,z,score});row.sort((a,b)=>a.score-b.score);
          if(row.length>9)row.pop();
        }
      }
    }
    return bands.map((_,s)=>{
      let min=Infinity;
      for(const a of samples[0][s])for(const b of samples[1][s]){
        min=Math.min(min,(a.x-b.x)**2+(a.y-b.y)**2+(a.z-b.z)**2);
      }
      return Number.isFinite(min)?Math.sqrt(min):null;
    });
  }
  function invalidate(){l.signature='';r.signature='';}
  return {invalidate,samePairs,contactPairs,measure,intersectsOffset,profile,witnesses,anchorPositions,projectedGap,digitGap};
}
