import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameLoop, bindGraphicsLifecycle, resizeDrawingBuffer} from '../dist/graphics-runtime.mjs';
import * as graphicsRuntime from '../dist/graphics-runtime.mjs';

function frames() {
  let id = 0;
  const pending = new Map();
  return {pending, request(fn) {pending.set(++id, fn);return id}, cancel(id) {pending.delete(id)}, flush() {const entries=[...pending];pending.clear();for(const [,fn] of entries)fn(16)}};
}

test('repeated resumes retain one loop; suspension cancels the pending frame', () => {
  const queue=frames();let draws=0;
  const loop=createFrameLoop(()=>draws++,queue);
  loop.start();loop.start();assert.equal(queue.pending.size,1);
  queue.flush();assert.equal(draws,1);assert.equal(queue.pending.size,1);
  loop.stop();queue.flush();assert.equal(draws,1);assert.equal(queue.pending.size,0);
  loop.start();queue.flush();assert.equal(draws,2);
});

test('one failed frame is reported and the following frame resumes normally', () => {
  const queue=frames(),errors=[];let draws=0;
  const loop=createFrameLoop(()=>{if(++draws===1)throw new Error('transient draw failure')}, {...queue,onError:error=>errors.push(error.message)});
  loop.start();
  assert.doesNotThrow(()=>queue.flush());
  assert.deepEqual(errors,['transient draw failure']);
  assert.equal(queue.pending.size,1);
  queue.flush();assert.equal(draws,2);assert.equal(queue.pending.size,1);
  loop.stop();
});

test('a stop and resume during drawing cannot create a second frame owner', () => {
  const queue=frames();let draws=0,loop;
  loop=createFrameLoop(()=>{draws++;if(draws===1){loop.stop();loop.start();loop.start()}},queue);
  loop.start();queue.flush();
  assert.equal(queue.pending.size,1);
  queue.flush();assert.equal(draws,2);assert.equal(queue.pending.size,1);
  loop.stop();
});

test('an idle frame releases its RAF and repeated wakeups still draw exactly once', () => {
  const queue=frames();let draws=0,moving=false;
  const loop=createFrameLoop(()=>{draws++;return moving},queue);
  loop.start();queue.flush();
  assert.equal(draws,1);assert.equal(queue.pending.size,0);
  loop.start();loop.start();queue.flush();
  assert.equal(draws,2);assert.equal(queue.pending.size,0);
  moving=true;loop.start();queue.flush();
  assert.equal(draws,3);assert.equal(queue.pending.size,1);
  moving=false;queue.flush();
  assert.equal(draws,4);assert.equal(queue.pending.size,0);
  loop.stop();
});

test('persistent frame failures stop after three attempts and invoke one fallback', () => {
  const queue=frames();let attempts=0,fallbacks=0;
  const loop=createFrameLoop(()=>{attempts++;throw new Error('persistent failure')},{...queue,onError:()=>{},onFatal:()=>fallbacks++});
  loop.start();
  for(let i=0;i<6;i++)assert.doesNotThrow(()=>queue.flush());
  assert.equal(attempts,3);assert.equal(fallbacks,1);assert.equal(queue.pending.size,0);
});

test('switching to native scrolling retains the visible paragraph instead of returning to the hero', () => {
  const queue=frames(),offsets=[];let top=160;
  const anchor={isConnected:true,getBoundingClientRect:()=>({top})};
  assert.doesNotThrow(()=>graphicsRuntime.preserveReadAnchor(anchor,()=>{top=2360},{request:queue.request,scrollBy:dy=>offsets.push(dy)}));
  assert.equal(offsets.length,0);queue.flush();
  assert.deepEqual(offsets,[2200]);
});
test('a detached reading anchor cannot move the recovered page', () => {
  const queue=frames(),offsets=[];
  const anchor={isConnected:true,getBoundingClientRect:()=>({top:160})};
  assert.doesNotThrow(()=>graphicsRuntime.preserveReadAnchor(anchor,()=>{anchor.isConnected=false},{request:queue.request,scrollBy:dy=>offsets.push(dy)}));
  queue.flush();assert.deepEqual(offsets,[]);
});

test('GPU loss suspends work and restoration waits for a visible page', () => {
  const canvas=new EventTarget(),page=new EventTarget(),host=new EventTarget(),queue=frames();
  let position=920,lost=0,restored=0;page.hidden=false;
  const loop=createFrameLoop(()=>position++,queue);
  const dispose=bindGraphicsLifecycle(canvas,{pause:()=>loop.stop(),resume:()=>loop.start(),lost:()=>lost++,restored:()=>restored++},page,host);
  queue.flush();assert.equal(position,921);
  const loss=new Event('webglcontextlost',{cancelable:true});canvas.dispatchEvent(loss);
  assert.equal(loss.defaultPrevented,true);queue.flush();assert.equal(position,921);assert.equal(lost,1);
  page.hidden=true;page.dispatchEvent(new Event('visibilitychange'));
  canvas.dispatchEvent(new Event('webglcontextrestored'));assert.equal(restored,1);assert.equal(queue.pending.size,0);
  page.hidden=false;page.dispatchEvent(new Event('visibilitychange'));assert.equal(queue.pending.size,1);
  host.dispatchEvent(new Event('pagehide'));assert.equal(queue.pending.size,0);
  host.dispatchEvent(new Event('pageshow'));host.dispatchEvent(new Event('pageshow'));assert.equal(queue.pending.size,1);
  dispose();assert.equal(queue.pending.size,0);page.dispatchEvent(new Event('visibilitychange'));assert.equal(queue.pending.size,0);
});

test('resize preserves resolution while allocating the drawing buffer only when changed', () => {
  const renderer={w:390,h:844,dpr:2.1,calls:0,getSize(v){return v.set(this.w,this.h)},getPixelRatio(){return this.dpr},setDrawingBufferSize(w,h,dpr){Object.assign(this,{w,h,dpr});this.calls++}};
  assert.equal(resizeDrawingBuffer(renderer,390,844,2.1),false);
  assert.equal(resizeDrawingBuffer(renderer,390,780,2.1),true);
  assert.equal(resizeDrawingBuffer(renderer,390,780,2.1),false);
  assert.equal(renderer.calls,1);assert.equal(renderer.dpr,2.1);
});

test('a moving mobile viewport is measured immediately but commits its buffer only after settling', () => {
  let now=0,id=0,measurements=0,commits=0,height=844,committedHeight=844;
  const timers=new Map();
  const advance=ms=>{now+=ms;for(const [key,timer] of [...timers])if(timer.at<=now){timers.delete(key);timer.fn()}};
  const resize=graphicsRuntime.createResizeHandler(()=>measurements++,()=>{commits++;committedHeight=height},{schedule:(fn,ms)=>{timers.set(++id,{fn,at:now+ms});return id},cancel:key=>timers.delete(key)});
  for(const next of [820,800,780,760,740,720,740,760,780,800,820,844]){height=next;resize();advance(50)}
  assert.equal(measurements,12);assert.equal(commits,0);
  advance(70);assert.equal(commits,1);assert.equal(committedHeight,844);assert.equal(timers.size,0);
});
