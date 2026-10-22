import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {bindGraphicsLifecycle,createFrameLoop} from '../dist/graphics-runtime.mjs';

const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const fallback=source.match(/^function useStaticFeed\(error\) \{[\s\S]*?^\}/m)[0];
const lifecycle=source.slice(source.indexOf('const animation = createFrameLoop('),source.indexOf('/* Fonts can remeasure'));

function page() {
  const canvas=Object.assign(new EventTarget(),{style:{},dataset:{},width:1170,height:2532});
  const document=Object.assign(new EventTarget(),{hidden:false,body:{dataset:{}}});
  const host=new EventTarget(),timers=new Map(),frames=new Map(),disposed=[];
  let id=0;
  const request=fn=>{frames.set(++id,fn);return id},cancel=key=>frames.delete(key);
  const texture={isTexture:true,dispose(){disposed.push('texture')}};
  const material={map:texture,uniforms:{noise:{value:texture}},dispose(){disposed.push('material')}};
  const geometry={dispose(){disposed.push('geometry')}};
  const world={scene:{traverse(fn){fn({geometry,material});fn({geometry,material})}},renderer:{dispose(){disposed.push('renderer')},forceContextLoss(){disposed.push('context')}}};
  const context={world,document,enhanced:true,continueBuild:null,contextLosses:0,graphicsLost:false,resizePending:false,t0:0,tSec:0,lossTimer:undefined,pre:{done(){}},performance:{now:()=>1000},console:{warn(){}},$:()=>canvas,frame:()=>false,useNativeFeed(){throw new Error('unexpected native fallback')},setTimeout(fn){timers.set(++id,fn);return id},clearTimeout:key=>timers.delete(key),requestAnimationFrame:request,
    createFrameLoop:(draw,options)=>createFrameLoop(draw,{request,cancel,...options}),
    bindGraphicsLifecycle:(target,callbacks)=>bindGraphicsLifecycle(target,callbacks,document,host),
  };
  vm.runInNewContext(`function wakeAnimation(){if(!document.hidden && enhanced) animation.start()};${fallback};${lifecycle}`,context);
  return {canvas,context,document,host,timers,frames,disposed,lose(){canvas.dispatchEvent(new Event('webglcontextlost',{cancelable:true}))},restore(){canvas.dispatchEvent(new Event('webglcontextrestored'))}};
}

test('context restoration resumes one renderer and cancels its fallback deadline',()=>{
  const p=page();assert.equal(p.frames.size,1);
  p.lose();assert.equal(p.frames.size,0);assert.equal(p.timers.size,1);
  assert.equal(p.document.body.dataset.graphics,'recovering');
  p.restore();assert.equal(p.frames.size,1);assert.equal(p.timers.size,0);
  assert.equal(p.context.graphicsLost,false);assert.equal(p.document.body.dataset.graphics,'active');
  assert.deepEqual(p.disposed,[]);
});

test('an unrecoverable GPU releases shared resources exactly once and shrinks its buffer',()=>{
  const p=page();p.lose();
  [...p.timers.values()][0]();
  assert.equal(p.context.world,null);assert.equal(p.timers.size,0);
  assert.equal(p.document.body.dataset.graphics,'unavailable');
  assert.equal(p.canvas.width,1);assert.equal(p.canvas.height,1);
  assert.deepEqual(p.disposed,['geometry','material','texture','renderer','context']);
  p.restore();p.lose();assert.equal(p.timers.size,0);
  assert.equal(p.disposed.length,5);
});

test('repeated GPU loss stops recovery without adding more work or resources',()=>{
  const p=page();p.lose();p.restore();p.lose();
  assert.equal(p.context.world,null);assert.equal(p.frames.size,0);assert.equal(p.timers.size,0);
  assert.equal(p.document.body.dataset.graphics,'unavailable');
  assert.equal(p.disposed.length,5);
});

test('returning to a hidden page does not restart graphics until it is visible',()=>{
  const p=page();p.document.hidden=true;p.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.frames.size,0);
  p.lose();p.restore();assert.equal(p.frames.size,0);
  p.document.hidden=false;p.document.dispatchEvent(new Event('visibilitychange'));
  p.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.frames.size,1);
});
