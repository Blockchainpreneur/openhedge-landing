import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {resizeDrawingBuffer} from '../dist/graphics-runtime.mjs';

const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const size=source.match(/^  size\(\) \{[\s\S]*?^  \}/m)[0];
function device(lowPower=true) {
  let width=390,height=844;
  const allocations=[];
  const renderer={w:1,h:1,dpr:1,getSize(v){return v.set(this.w,this.h)},getPixelRatio(){return this.dpr},setDrawingBufferSize(w,h,dpr){Object.assign(this,{w,h,dpr});allocations.push({w,h,dpr})}};
  const context={LOW_POWER:lowPower,devicePixelRatio:3,resizeDrawingBuffer,dprCap:()=>Math.sqrt(1.5e6/(width*height))};
  vm.runInNewContext(`class World {${size}}; this.World=World`,context);
  const world=new context.World();
  world.renderer=renderer;
  world.viewport=()=>{world.W=width;world.H=height};
  return {world,allocations,resize(w,h){width=w;height=h;world.size()}};
}

test('mobile browser toolbar changes keep one GPU buffer while measuring the visible viewport',()=>{
  const d=device();d.resize(390,844);
  for(let i=0;i<30;i++)d.resize(390,i%2?844:720);
  assert.equal(d.allocations.length,1);
  assert.equal(d.world.H,844);
  assert.equal(d.world.bufferH,844);
  d.resize(390,720);
  assert.equal(d.world.H,720);
  assert.equal(d.world.bufferH,844);
});

test('a mobile orientation change resizes once then reuses the new buffer',()=>{
  const d=device();d.resize(390,844);d.resize(844,390);
  d.resize(844,330);d.resize(844,390);
  assert.equal(d.allocations.length,2);
  assert.equal(d.world.bufferW,844);assert.equal(d.world.bufferH,390);
});

test('desktop windows still resize their buffer in both dimensions',()=>{
  const d=device(false);d.resize(1440,900);d.resize(1440,700);
  assert.equal(d.allocations.length,2);
  assert.equal(d.world.bufferH,700);
});
