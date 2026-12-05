export const splitLabels=Object.freeze(['Front','Side']);

export function splitPanels(width,height){
  const first=Math.floor(width/2);
  return [
    {x:0,y:0,width:first,height,label:splitLabels[0]},
    {x:first,y:0,width:width-first,height,label:splitLabels[1]}
  ];
}

// Canvas labels mirror the preview badges. The browser UI itself is not captured.
export function drawSplitTitles(ctx,width,height){
  const unit=Math.max(1,width/600);
  const x=Math.floor(width/2);
  ctx.save();
  ctx.fillStyle='#8e7751';
  ctx.fillRect(x,0,Math.max(1,unit),height);
  ctx.font=`600 ${Math.round(14*unit)}px system-ui, sans-serif`;
  ctx.textBaseline='middle';
  for(const panel of splitPanels(width,height)){
    const left=panel.x+9*unit,top=9*unit,w=ctx.measureText(panel.label).width+16*unit,h=23*unit;
    ctx.fillStyle='#161719';
    ctx.fillRect(left,top,w,h);
    ctx.fillStyle='#ead8b4';
    ctx.fillText(panel.label,left+8*unit,top+h/2);
  }
  ctx.restore();
}
