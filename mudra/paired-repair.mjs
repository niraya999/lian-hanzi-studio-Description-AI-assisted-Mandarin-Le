// A crossing creates opposite targets centred at the two surface points' midpoint.
export function splitContact(normal,depth,margin=.002){
  const half=(Math.max(0,depth)+margin)/2;
  const first=normal.map(x=>x*half);
  return [first,first.map(x=>-x)];
}

// Damped least squares: fit joint changes to both sides' target displacements.
// Each column is the measured change in the actual skinned contact points.
export function fitContactSteps(columns,desired,damping=.000035){
  const n=columns.length;
  if(!n)return [];
  const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
  const a=columns.map((col,i)=>[...columns.map((other,j)=>dot(col,other)+(i===j?damping:0)),dot(col,desired)]);
  for(let i=0;i<n;i++){
    let pivot=i;for(let j=i+1;j<n;j++)if(Math.abs(a[j][i])>Math.abs(a[pivot][i]))pivot=j;
    [a[i],a[pivot]]=[a[pivot],a[i]];
    const scale=a[i][i];if(Math.abs(scale)<1e-12)continue;
    for(let j=i;j<=n;j++)a[i][j]/=scale;
    for(let k=0;k<n;k++)if(k!==i){
      const f=a[k][i];
      if(f!==0)for(let j=i;j<=n;j++)a[k][j]-=f*a[i][j];
    }
  }
  return a.map(row=>row[n]);
}
