import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const frame=source.match(/^function frame\(now\) \{[\s\S]*?^\}/m)[0];
function page() {
  const canvas={dataset:{}};
  const scroller={skew:0,current:100,update(){}};
  const world={ready:true,mx:0,my:0,W:390,H:844,groups:{signals:{}},renders:[],render(vis){this.renders.push(vis.length)}};
  const context={enhanced:true,t0:0,tSec:0,updateCursor:()=>false,resizePending:false,scroller,cards:{list:[],update(){}},world,graphicsLost:false,mouseX:0,mouseY:0,lerp:(a,b,t)=>a+(b-a)*t,STATES:{signals:{}},stageRect:()=>({x:0,y:0,w:390,h:500}),REDUCED:false,$:()=>canvas};
  vm.runInNewContext(frame,context);
  return {context,canvas,world,scroller,draw:()=>context.frame(1000)};
}

test('a settled CSS section yields the shared loop while the 3D scene keeps animating',()=>{
  const p=page();
  assert.equal(p.draw(),false);assert.equal(p.canvas.dataset.rendering,'idle');
  p.context.cards.list=[{g:1,state:'signals',stage:{}}];
  assert.equal(p.draw(),true);assert.equal(p.canvas.dataset.rendering,'active');
  p.context.cards.list=[];
  assert.equal(p.draw(),false);assert.deepEqual(p.world.renders,[0,1,0]);
});

test('a lost or unavailable GPU yields without preventing native content updates',()=>{
  const p=page();let updates=0;p.context.cards.update=()=>updates++;
  p.context.graphicsLost=true;
  assert.equal(p.draw(),false);assert.equal(updates,1);
  p.context.world=null;
  assert.equal(p.draw(),false);assert.equal(updates,2);
});

test('cursor settling continues briefly and reduced-motion scenes settle after drawing',()=>{
  const p=page();p.context.updateCursor=()=>true;
  assert.equal(p.draw(),true);
  p.context.updateCursor=()=>false;
  p.context.cards.list=[{g:1,state:'signals',stage:{}}];p.context.REDUCED=true;
  assert.equal(p.draw(),false);assert.deepEqual(p.world.renders,[0,1]);
});
