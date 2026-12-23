// Five views use the same in-memory specimens. No product or media API.
export type Value = { id: string; text: string };
export type Group = { name: string; values: Value[] };
export type Combination = { key: string; label: string; values: Value[] };
export const initial = (): Group[] => [
  { name: '颜色', values: [{id:'walnut', text:'胡桃色'}, {id:'oak', text:'原木色'}] },
  { name: '尺寸', values: [{id:'short', text:'800mm'}, {id:'long', text:'1000mm'}] },
  { name: '款式', values: [{id:'one', text:'单盆'}, {id:'two', text:'双盆'}] },
];

export function combinations(groups: Group[]): Combination[] {
  return groups.reduce<Value[][]>((prefixes, group) =>
    prefixes.flatMap(pre => group.values.filter(v => v.text.trim()).map(v => [...pre, v])), [[]])
    .map(values => ({ values, key: values.map(v => v.id).join('/'), label: values.map(v => v.text).join(' / ') }));
}

// Original product miniatures with studio lighting, wood grain and one or two ceramic basins.
function vanity(oak: boolean, long: boolean, twin: boolean) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 480;
  const c = canvas.getContext('2d')!;
  let seed = 1234;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  function gradient(x1:number,y1:number,x2:number,y2:number,...colors:string[]) {
    const g = c.createLinearGradient(x1,y1,x2,y2);
    colors.forEach((col,i) => g.addColorStop(i/(colors.length-1),col));
    return g;
  }
  type Paint = CanvasGradient | string;
  function rect(x:number,y:number,w:number,h:number,color:Paint,r: number | number[]=0) {
    c.fillStyle=color; c.beginPath(); c.roundRect(x,y,w,h,r); c.fill();
  }
  function oval(x:number,y:number,w:number,h:number,col:Paint) {
    c.beginPath(); c.ellipse(x,y,w,h,0,0,Math.PI*2); c.fillStyle=col; c.fill();
  }
  function shadow(blur=0, x=0,y=0,col='#3926155c') {
    c.shadowColor = blur ? col : 'transparent'; c.shadowBlur=blur; c.shadowOffsetX=x; c.shadowOffsetY=y;
  }
  const w=long?416:344, x=(480-w)/2;
  rect(0,0,480,480,gradient(0,0,480,180,'#c0b4a4','#ede8dd','#f9f5ed'));
  for(let i=0;i<4200;i++) rect(random()*480,random()*480,random()*4,1,'#92745710');
  for(let i=0;i<3;i++) rect(i*202+30,0,1,422,'#93877833');
  rect(0,423,480,57,gradient(0,423,0,480,'#c2b7a7','#e8e2d6'));
  const mirrors = twin ? [240-w*.235,240+w*.235] : [240];
  for (const cx of mirrors) {
    const radius=twin?w*.205:139;
    shadow(16,-4,7);
    oval(cx,12,radius+5,radius+5,'#876540'); shadow();
    oval(cx,12,radius,radius,gradient(100,0,300,126,'#ada798','#e5dfd2','#d1cbc1','#b6b0a2'));
    c.save(); c.beginPath();c.arc(cx,12,radius,0,2*Math.PI);c.clip();
    rect(cx+6,0,24,180,'#fffff96e'); rect(cx+36,0,54,180,'#fffff96e'); c.restore();
  }
  shadow(34,-15,35,'#24170678'); rect(x+7,231,w-14,148,'#524035',3); shadow();
  rect(x+6,221,w-12,160,'#261c15',2);
  const step=(w-12)/(long?3:2);
  for(let col=0;col<(long?3:2);col++) {
    const left=x+6+step*col;
    for(let j=0;j<2;j++) {
      const y=233+76*j;
      rect(left,y,step-2,71,oak?gradient(left,y,left+step,y,'#c29862','#d7ae74','#e1bd87','#c49e6d'):
        gradient(left,y,left+step,y,'#674128','#835337','#925e3b','#694028'),1);
      for(let i=0;i<step-5;i++){
        const offset=random()*6-3;
        c.beginPath();c.moveTo(left+i+2,y); c.bezierCurveTo(left+i+offset,y+6,left+i+2-offset,y+55,left+i+2,y+71);
        c.strokeStyle=random()>.55?'rgba(46,20,3,'+random()*.24+')':'rgba(250,205,151,'+random()*.21+')';
        c.stroke();
      }
      rect(left,y,step-2,70,gradient(0,y,0,y+71,'#1b100847','#230c0400','#fff4dd09'));
      rect(left+step*.35,y,step*.3,4,'#382c20',1);
    }
  }
  shadow(4,0,5);rect(x,214,w,20,'#ded8cd',2); shadow();
  c.beginPath(); c.moveTo(x+14,181); c.lineTo(x+w-14,181); c.lineTo(x+w,217); c.lineTo(x,217);
  c.fillStyle=gradient(0,181,0,217,'#e7e4de','#ffffff');c.fill();
  for(const cx of mirrors) {
    const b=twin?w*.19:119;
    rect(cx-5,118,10,75,gradient(cx-5,0,cx+5,0,'#191b18','#646660','#212423'),3);
    rect(cx-5,118,30,8,'#292b28',2);rect(cx+17,120,8,13,'#20201e',2);
    shadow(9,-4,6);oval(cx,195,b-5,12,'#a09d91');shadow();
    rect(cx-b,165,b*2,40,gradient(cx-b,0,cx+b,0,'#bbb8ae','#eceae6','#fffefa','#eae8de'),[0,0,22,22]);
    oval(cx,165,b,13,'#fff');oval(cx,166,b-9,9,gradient(0,157,0,177,'#b5b4ac','#e0ded7','#f4f1e9'));
  }
  const vase=x+w-33;
  if(!twin) {
    for(let i=0;i<22;i++){
      const dx=random()*65-38, dy=55+random()*69;
      c.beginPath();c.moveTo(vase,169);c.lineTo(vase+dx,187-dy); c.strokeStyle='#50563d';c.stroke();
      c.save();c.translate(vase+dx,186-dy);c.rotate(dx/37);
      oval(0,0,5+random()*4,14,random()>.42?'#38472e':'#758056');c.restore();
    }
    rect(vase-9,142,18,33,'#b8b3a3',4);
    oval(vase,171,18,24,gradient(vase-18,0,vase+18,0,'#918678','#d0c6b6','#fbf4ec'));
  }
  const soap=x+31;
  rect(soap-9,152,18,43,gradient(soap-9,0,soap+9,0,'#281a10','#825029','#342616'),4);
  rect(soap-4,143,8,10,'#29261e');rect(soap-4,141,16,4,'#29261e');rect(soap-9,166,18,15,'#f3eee3');
  return canvas.toDataURL('image/jpeg',.93);
}
export function fixtures() {
  const woodSmall = vanity(false,false,false), woodLarge = vanity(false,true,false);
  const paleSmall = vanity(true,false,false), paleLarge = vanity(true,true,true);
  return {
    walnut:woodSmall, oak:paleSmall,
    'walnut/short':woodSmall, 'walnut/long':woodLarge, 'oak/short':paleSmall,
    'walnut/short/one':woodSmall, 'walnut/short/two':vanity(false,false,true),
    'walnut/long/one':woodLarge, 'oak/short/one':paleSmall, 'oak/long/two':paleLarge
  } as Record<string,string>;
}
