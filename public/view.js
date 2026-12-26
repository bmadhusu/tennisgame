// Original pixel art, drawn at 640x400. World coordinates still belong to the server.
export function project(x, y, z = 0, side = 1) {
  const depth = (y * side + 460) / 920;
  const scale = .48 + .52 * depth;
  return { x: 320 + x * side * scale * .95 + 12 * (depth - .5),
    y: 116 + 256 * depth / (1.45 - .45 * depth) - z * .58 * scale, scale };
}
const glyphs = {
  A:['01110','10001','10001','11111','10001','10001','10001'], B:['11110','10001','10001','11110','10001','10001','11110'],
  C:['01111','10000','10000','10000','10000','10000','01111'], D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'], F:['11111','10000','10000','11110','10000','10000','10000'],
  G:['01111','10000','10000','10111','10001','10001','01111'], H:['10001','10001','10001','11111','10001','10001','10001'],
  I:['111','010','010','010','010','010','111'], J:['00111','00010','00010','00010','10010','10010','01100'],
  K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'],
  M:['10001','11011','10101','10101','10001','10001','10001'], N:['10001','11001','10101','10011','10001','10001','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'],
  Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'],
  W:['10001','10001','10001','10101','10101','10101','01010'], X:['10001','10001','01010','00100','01010','10001','10001'],
  Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'],
  0:['01110','10001','10011','10101','11001','10001','01110'], 1:['010','110','010','010','010','010','111'],
  2:['01110','10001','00001','00010','00100','01000','11111'], 3:['11110','00001','00001','01110','00001','00001','11110'],
  4:['00010','00110','01010','10010','11111','00010','00010'], 5:['11111','10000','10000','11110','00001','00001','11110'],
  6:['01110','10000','10000','11110','10001','10001','01110'], 7:['11111','00001','00010','00100','01000','01000','01000'],
  8:['01110','10001','10001','01110','10001','10001','01110'], 9:['01110','10001','10001','01111','00001','00001','01110'],
  ':':['0','1','0','0','1','0','0'], '-':['000','000','000','111','000','000','000'], '/':['00001','00001','00010','00100','01000','10000','10000'],
};
function text(ctx, value, x, y, color = '#f7f5d9', size = 1) {
  ctx.fillStyle = color;
  for (const ch of String(value).toUpperCase()) {
    const g = glyphs[ch];
    if (g) {
      g.forEach((row, j) => [...row].forEach((bit, i) => { if (bit === '1') ctx.fillRect(x + i * size, y + j * size, size, size); }));
      x += (g[0].length + 1) * size;
    } else x += 4 * size;
  }
}
function rect(ctx, x,y,w,h,color) { ctx.fillStyle=color;ctx.fillRect(Math.round(x),Math.round(y),w,h); }
function poly(ctx, points, color) {
  ctx.fillStyle=color;ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.closePath();ctx.fill();
}
const spriteCache = new Map();
function playerSprite(near, frame, swing) {
  const key = `${near}-${frame}-${swing}`;
  if (spriteCache.has(key)) return spriteCache.get(key);
  const sprite = document.createElement('canvas');sprite.width=44;sprite.height=48;
  const c=sprite.getContext('2d'), skin='#edb47e', shade='#b87959', shirt=near?'#43d7d5':'#f88379', dark=near?'#228caa':'#b34d68';
  const r=(x,y,w,h,col)=>rect(c,x,y,w,h,col);
  const stride = [0,3,0,-3][frame];
  // Legs and shoes, with four running frames.
  r(16-stride,31,5,10,shade);r(23+stride,31,5,10,skin);
  r(14-stride,40,8,4,'#142442');r(22+stride,40,8,4,'#142442');
  r(14-stride,39,8,3,'#f4f5e3');r(22+stride,39,8,3,'#f4f5e3');
  // Shirt silhouette, shaded shorts, collar.
  r(14,16,16,14,dark);r(16,15,12,12,shirt);r(14,27,16,6,'#b7d5e4');r(16,27,12,4,'#f4f5e3');r(21,31,3,3,'#506285');
  r(19,13,6,4,shade);r(17,4,11,10,skin);r(16,5,2,6,shade);r(17,3,10,4,'#68433b');r(16,4,3,5,'#68433b');
  r(16,5,13,2,'#f6f3d9');r(near?16:24,7,5,2,'#fffde8');
  if(near){r(18,8,8,5,'#68433b');r(19,13,6,2,shade);}else{r(24,9,2,2,'#233153');r(25,12,3,1,shade);}
  r(11,18,5,8,skin);r(12,25,5,3,'#f3f5e1');
  // A large, readable racket and a distinct follow-through pose.
  if(swing){
    r(28,17,9,4,skin);r(34,13,4,6,skin);r(35,11,3,4,'#f5f5dd');r(33,7,9,3,'#172846');
    r(32,0,10,2,'#f4f5df');r(30,2,2,8,'#f4f5df');r(41,2,2,8,'#f4f5df');r(32,10,9,2,'#f4f5df');r(33,3,7,6,'#98bca0');
    r(34,3,1,6,'#e3efd1');r(37,3,1,6,'#e3efd1');r(33,5,7,1,'#e3efd1');
  }else{
    r(28,18,5,9,skin);r(29,25,5,3,'#f3f5e1');r(32,28,3,7,'#182b4a');
    r(33,33,8,2,'#f4f5df');r(31,35,2,9,'#f4f5df');r(41,35,2,9,'#f4f5df');r(33,44,8,2,'#f4f5df');r(34,36,6,7,'#98bca0');r(35,36,1,7,'#e3efd1');r(38,36,1,7,'#e3efd1');r(34,39,6,1,'#e3efd1');
  }
  spriteCache.set(key,sprite);return sprite;
}
const motion = new Map();
function drawPlayer(ctx, p, i, side, time) {
  const near = i === (side===1?0:1), pos = project(p.x,p.y,0,side), size=pos.scale*1.18;
  const old=motion.get(i);const moving=old && Math.hypot(old.x-p.x,old.y-p.y)>.05;
  motion.set(i,{x:p.x,y:p.y});
  const frame = moving ? Math.floor(time/100)%4 : 0;
  rect(ctx,pos.x-10*size,pos.y-1,24*size,4*size,'#163d6370');
  ctx.drawImage(playerSprite(near,frame,p.swing>0),Math.round(pos.x-22*size),Math.round(pos.y-43*size),Math.round(44*size),Math.round(48*size));
  if(near){poly(ctx,[{x:pos.x-4,y:pos.y+9},{x:pos.x+4,y:pos.y+9},{x:pos.x,y:pos.y+5}],'#f9f077');}
}
function label(points,i) {
  if(points[0]>=3&&points[1]>=3)return points[i]>points[1-i]?'AD':'40';
  return ['0','15','30','40'][Math.min(points[i],3)];
}
export function renderCourt(ctx, { game, smooth, slot=0, ready=false, practice=false, touch=false, time=0 }) {
  ctx.imageSmoothingEnabled=false;
  const side=slot===1?-1:1;
  const at=(x,y,z=0)=>project(x,y,z,side);
  const area=(x1,y1,x2,y2,color)=>poly(ctx,[at(x1,y1),at(x2,y1),at(x2,y2),at(x1,y2)],color);
  const line=(x1,y1,x2,y2,color='#e6f0dc',width=1,z=0)=>{
    const a=at(x1,y1,z),b=at(x2,y2,z);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();ctx.moveTo(Math.round(a.x),Math.round(a.y));ctx.lineTo(Math.round(b.x),Math.round(b.y));ctx.stroke();
  };
  rect(ctx,0,0,640,400,'#469559');
  // Stadium stands: a small fixed palette and deterministic crowd, no downloaded art.
  rect(ctx,0,54,640,60,'#253e58');
  for(let row=0;row<4;row++){
    rect(ctx,0,62+row*13,640,2,'#52727c');
    for(let col=0;col<80;col++){
      const x=col*8+(row%2)*4,y=61+row*13;
      const colors=['#f0c98e','#ecddae','#7996b0','#de7c69','#75b6a8'];
      rect(ctx,x,y,3,3,colors[(col*7+row*3)%5]);rect(ctx,x-1,y+3,5,5,colors[(col*3+row+2)%5]);
    }
  }
  rect(ctx,0,111,640,17,'#e4e1ba');
  for(let i=0;i<5;i++){
    rect(ctx,i*132+3,114,126,11,i%2?'#2f7294':'#233654');
    text(ctx,['RALLY CLUB','PLAY TOGETHER','CENTRE COURT','RALLY CLUB','GOOD GAME'][i],i*132+10,116,'#f3ebc8');
  }
  for(let i=0;i<38;i++){rect(ctx,(i*97)%640,133+(i*43)%245,2,1,'#6ca56a');}
  area(-300,-420,300,420,'#32774e');
  area(-250,-360,250,360,'#387cb3');
  area(-210,-360,210,360,'#488dba');
  // Soft bands on a bright blue hard court.
  for(let y=-360;y<360;y+=120)area(-210,y,210,y+60,'#4b90bc');
  [-250,-210,210,250].forEach(x=>line(x,-360,x,360));
  [-360,360].forEach(y=>line(-250,y,250,y));
  [-170,170].forEach(y=>line(-210,y,210,y));line(0,-170,0,170);
  line(0,-360,0,-348);line(0,348,0,360);
  // Courtside umpire and ball kids.
  const chair=at(-292,0);rect(ctx,chair.x-11,chair.y-30,3,32,'#eee9c9');rect(ctx,chair.x+4,chair.y-30,3,32,'#eee9c9');rect(ctx,chair.x-13,chair.y-31,21,4,'#172d50');
  rect(ctx,chair.x-6,chair.y-43,7,7,'#edb786');rect(ctx,chair.x-8,chair.y-36,12,7,'#e7e9d1');
  for(const [x,y] of [[-280,-335],[280,335]]){const p=at(x,y);rect(ctx,p.x,p.y-12,5,5,'#edb786');rect(ctx,p.x-1,p.y-7,7,8,'#f4e8b9');}
  const net=()=>{
    const a=at(-280,0),b=at(280,0),top=at(-280,0,24);
    poly(ctx,[{x:a.x,y:a.y+5},{x:b.x,y:b.y+5},{x:b.x+4,y:b.y+11},{x:a.x+4,y:a.y+11}],'#244d6980');
    rect(ctx,a.x,top.y,b.x-a.x,a.y-top.y,'#263a4bc9');
    for(let x=Math.ceil(a.x);x<b.x;x+=5)rect(ctx,x,top.y,1,Math.ceil(a.y-top.y),'#a4b9ae');
    for(let y=top.y+3;y<a.y;y+=3)rect(ctx,a.x,y,Math.ceil(b.x-a.x),1,'#92aaa0');
    rect(ctx,a.x,top.y,Math.ceil(b.x-a.x),2,'#f6f0d1');
    [a,b].forEach(p=>{rect(ctx,p.x-2,top.y-2,4,Math.ceil(p.y-top.y)+6,'#eee6bc');rect(ctx,p.x-3,p.y+3,6,3,'#203c55');});
  };
  const players=smooth?.players||[{x:-30,y:325,swing:0},{x:25,y:-325,swing:0}];
  const layers=players.map((p,i)=>({depth:p.y*side,draw:()=>drawPlayer(ctx,p,i,side,time)}));
  layers.push({depth:0,draw:net});
  const ball=smooth?.ball;
  if(ball){
    const ground=at(ball.x,ball.y),p=at(ball.x,ball.y,Math.max(0,ball.z));
    rect(ctx,ground.x-3,ground.y,7*ground.scale,2,'#173f6680');
    layers.push({depth:ball.y*side,draw:()=>{
      const r=Math.max(2,Math.round(3*p.scale));rect(ctx,p.x-r,p.y-r,r*2+1,r*2+1,'#d9e64d');rect(ctx,p.x-r,p.y-r,r+1,r,'#fff9b0');
    }});
  }
  layers.sort((a,b)=>a.depth-b.depth).forEach(l=>l.draw());
  // Pixel scoreboard is drawn last, independent of court perspective.
  rect(ctx,0,0,640,54,'#172640');rect(ctx,0,52,640,2,'#7a9c9a');
  text(ctx,'RALLY CLUB',14,10,'#f7ed8b',2);text(ctx,practice?'PRACTICE MATCH':'FRIENDLY SINGLES',15,33,'#9fbcc6');
  const points=game?.points||[0,0],games=game?.games||[0,0];
  for(let i=0;i<2;i++){
    const x=331+i*151;rect(ctx,x-9,6,142,40,'#263b59');rect(ctx,x-9,6,3,40,i===slot?'#43d7d5':'#f88379');
    text(ctx,i===slot?'YOU':practice?'COACH':'FRIEND',x,10,i===slot?'#74e5e2':'#ffb1a0');
    text(ctx,`G ${games[i]}`,x,29,'#adcad1');text(ctx,label(points,i),x+65,24,'#fbef9b',2);
    if(game?.server===i)rect(ctx,x+54,12,3,3,'#f7ed8b');
  }
  rect(ctx,0,376,640,24,'#172640');
  const status=!game?'WELCOME TO CENTRE COURT':!ready?'WAITING FOR PLAYER':game.phase==='serve'?(game.server===slot?touch?'TAP SWING TO SERVE':'PRESS SPACE TO SERVE':'OPPONENT TO SERVE'):game.phase==='point'?game.message.split(' · ')[0]:game.phase==='finished'?'MATCH COMPLETE':`RALLY ${game.rally}`;
  text(ctx,status,14,385,'#f7ed8b');text(ctx,touch?'STICK MOVE / TAP SWING':'WASD MOVE / SPACE SWING',388,385,'#9fbcc6');
}
