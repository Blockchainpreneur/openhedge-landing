import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const code=await readFile(new URL('../dist/boot.js',import.meta.url),'utf8');
function intro() {
  const classes=()=>{const set=new Set();return {set,add:x=>set.add(x),remove:x=>set.delete(x)}};
  const root={classList:classes()},pre={classList:classes()},body={dataset:{}};
  const timers=new Map(),events=new Map();let now=0,id=0;
  vm.runInNewContext(code,{document:{documentElement:root,body,querySelector:()=>pre},performance:{now:()=>now},setTimeout:(fn,delay)=>{timers.set(++id,{fn,at:now+delay});return id},clearTimeout:id=>timers.delete(id),addEventListener:(name,fn)=>events.set(name,fn)});
  return {root,pre,body,ready:()=>events.get('landing-ready')(),advance(ms){now+=ms;for(const [id,timer] of [...timers])if(timer.at<=now){timers.delete(id);timer.fn()}},timers};
}
test('the intro opens the page even when the 3D module never becomes ready',()=>{
  const i=intro();assert.ok(i.root.classList.set.has('booting'));
  i.advance(3500);i.advance(1);
  assert.equal(i.body.dataset.ready,'1');assert.ok(i.pre.classList.set.has('done'));
  assert.equal(i.root.classList.set.has('booting'),false);
});
test('early readiness keeps a brief stable intro; late readiness cannot show it again',()=>{
  const i=intro();i.advance(50);i.ready();i.advance(569);
  assert.equal(i.body.dataset.ready,undefined);
  i.advance(1);assert.equal(i.body.dataset.ready,'1');
  i.ready();assert.equal(i.timers.size,0);assert.ok(i.pre.classList.set.has('done'));
});
