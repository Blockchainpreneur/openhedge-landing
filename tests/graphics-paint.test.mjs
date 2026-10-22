import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Run the actual paint boundary with a recording GPU adapter. A real WebGL
// context requires a browser; the browser audit also checks the same clears.
const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const paint=source.match(/World\.prototype\.render = function[\s\S]*?^};/m)?.[0];
function surface() {
  const state={cam:{},pose(){}};
  const body={prepend(canvas){canvas.parentElement=this}};
  const context={World:function(){},document:{body},smooth:x=>x,sat:x=>x,STAGE_HEX:0x080914,getComputedStyle:()=>({borderTopLeftRadius:'20px'}),STATES:{fixture:state,access:state,converge:state}};
  vm.runInNewContext(paint,context);
  const world=new context.World();let clears=0,draws=0;const viewports=[],scissors=[],colors=[];
  const classes=new Set();const cameras=[];
  const canvas={style:{},parentElement:body,classList:{contains:n=>classes.has(n),add:n=>classes.add(n),remove:n=>classes.delete(n)}};
  Object.assign(world,{W:390,H:844,bufferW:390,bufferH:844,canvas,scene:{},hideAll(){},setAxis(){},poseDust(){},keepOut(){return null},aimCamera(cam,rect){cameras.push({...rect});return {}}});
  world.renderer={setRenderTarget(){},setScissorTest(){},setViewport(...rect){viewports.push(rect)},setClearColor(...color){colors.push(color)},setScissor(...rect){scissors.push(rect)},clear(){clears++},render(){draws++}};
  return {world,body,cameras,viewports,scissors,colors,counts:()=>({clears,draws})};
}
const visible=[{c:{i:0,state:'fixture',p:.5,g:1,el:{dataset:{ax:'blue',lum:'light'}}},rect:{x:0,y:0,w:390,h:600}}];

test('a CSS-only section clears the canvas once without continuously repainting it',()=>{
  const s=surface();for(let i=0;i<60;i++)s.world.render([],i/60);
  assert.deepEqual(s.counts(),{clears:1,draws:0});
});
test('reusing a buffer during a resize keeps a 3D aperture aligned to its CSS rectangle',()=>{
  const s=surface();s.world.W=780;s.world.H=422;
  const rect={x:100,y:50,w:400,h:200};
  s.world.render([{...visible[0],rect}],0);
  assert.deepEqual(s.viewports,[[0,0,390,844],[50,100,200,400]]);
  assert.deepEqual(s.scissors,[[50,100,200,400]]);
});
test('leaving a 3D chapter clears its old image once and returning resumes animation',()=>{
  const s=surface();s.world.render(visible,0);
  const first=s.counts();
  for(let i=1;i<=30;i++)s.world.render([],i/60);
  assert.equal(s.counts().clears,first.clears+1);
  assert.equal(s.counts().draws,1);
  s.world.render(visible,1);s.world.render(visible,1.02);
  assert.equal(s.counts().draws,3);
});

test('a dark aperture fades with its card instead of painting an opaque rectangle during entry',()=>{
  const s=surface();
  const chapter={...visible[0],c:{...visible[0].c,g:.5,el:{dataset:{ax:'blue',lum:'dark'}}}};
  s.world.render([chapter],0);
  assert.deepEqual(s.colors.at(-1),[0x080914,.25]);
});
test('scrolling a card does not recut the fixed canvas around a moving DOM rectangle',()=>{
  const s=surface();
  let measurements=0;
  const stage={offsetWidth:326,getBoundingClientRect:()=>{measurements++;return {left:32,top:80,right:358,bottom:920,width:326,height:840}}};
  const chapter={...visible[0],c:{...visible[0].c,state:'access',stage}};
  s.world.render([chapter],0);
  s.world.render(visible,1);
  assert.equal(measurements,0);
  assert.deepEqual(s.world.canvas.style,{});
});

test('the dark hero carries the existing canvas inside its native scrolling card',()=>{
  const s=surface();
  const stage={clientWidth:367,clientHeight:620,prepend(canvas){canvas.parentElement=this}};
  const hero={...visible[0],c:{...visible[0].c,state:'converge',stage,el:{dataset:{ax:'blue',lum:'dark'}}}};
  s.world.render([hero],0);
  assert.equal(s.world.canvas.parentElement,stage);
  assert.equal(s.world.canvas.classList.contains('world-local'),true);
  assert.deepEqual(s.cameras.at(-1),{w:367,h:620});
  assert.deepEqual(s.colors.at(-1),[0x080914,1]);
  assert.equal(s.counts().draws,1);
});
test('scrolling past the hero preserves its camera framing and returns the same canvas for other scenes',()=>{
  const s=surface();
  const stage={clientWidth:367,clientHeight:620,prepend(canvas){canvas.parentElement=this}};
  const hero={...visible[0],c:{...visible[0].c,state:'converge',stage,el:{dataset:{ax:'blue',lum:'dark'}}}};
  s.world.render([{...hero,rect:{x:12,y:0,w:367,h:200}}],0);
  s.world.render([{...hero,rect:{x:12,y:0,w:367,h:80}}],.1);
  assert.deepEqual(s.cameras,[{w:367,h:620},{w:367,h:620}]);
  s.world.render(visible,.2);
  assert.equal(s.world.canvas.parentElement,s.body);
  assert.equal(s.world.canvas.classList.contains('world-local'),false);
});
