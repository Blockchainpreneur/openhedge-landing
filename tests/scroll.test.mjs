import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// Exercise the actual controller against browser boundaries. Rendering is
// checked in the real browser; these cases catch scroll ownership regressions.
const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const controller=source.match(/class Scroller \{[\s\S]*?^\}/m)?.[0];
function page() {
  let now=1000;
  const host=new EventTarget(),document=new EventTarget();
  Object.assign(host,{scrollY:0,scrollTo({top}){this.scrollY=top}});
  document.scrollingElement={scrollHeight:3000};
  const cards=[{el:{id:'top',offsetTop:100,offsetHeight:800,focus(){}}},{el:{id:'second',offsetTop:1400,offsetHeight:900,focus(){}}}];
  document.getElementById=id=>cards.find(c=>c.el.id===id)?.el;
  const wrap={style:{}},feed={scrollHeight:3000};
  const context={window:host,document,innerHeight:844,enhanced:true,REDUCED:false,
    location:{hash:''},performance:{now:()=>now},requestAnimationFrame(){},
    addEventListener:host.addEventListener.bind(host),NARROW:()=>true,$:()=>({offsetHeight:68}),
    clamp:(v,a,b)=>Math.min(b,Math.max(a,v)),lerp:(a,b,t)=>a+(b-a)*t};
  vm.runInNewContext(controller+'\nthis.Controller=Scroller;',context);
  const scroll=new context.Controller(wrap,feed);scroll.measure(cards);
  return {host,wrap,scroll,tick(){now+=16.667;scroll.update()}};
}

test('wheel and page keys remain owned by the browser rather than being canceled by the landing',()=>{
  const p=page();
  for(const [name,fields] of [['wheel',{deltaY:170,deltaMode:0}],['keydown',{key:'PageDown'}]]) {
    const event=Object.assign(new Event(name,{cancelable:true}),fields);
    p.host.dispatchEvent(event);assert.equal(event.defaultPrevented,false,name);
  }
});
test('animation follows the exact native scroll position and does not settle into a card',()=>{
  const p=page();p.host.scrollY=173;
  for(let i=0;i<120;i++)p.tick();
  assert.equal(p.scroll.current,173);
  assert.equal(p.host.scrollY,173);
  assert.equal(p.wrap.style.transform,undefined);
  p.host.scrollY=119;p.tick();assert.equal(p.scroll.current,119);
});
test('in-page links scroll the document to the requested card',()=>{
  const p=page();assert.equal(p.scroll.goToHash('#second',true),true);
  assert.equal(p.host.scrollY,1300);p.tick();assert.equal(p.scroll.current,1300);
  assert.equal(p.scroll.goToHash('#missing'),false);assert.equal(p.host.scrollY,1300);
});
test('browser overscroll is bounded for animation without moving the document',()=>{
  const p=page();
  for(const [position,expected] of [[-45,0],[500,500],[2300,2156]]) {
    p.host.scrollY=position;p.tick();
    assert.equal(p.scroll.current,expected);assert.equal(p.host.scrollY,position);
  }
});
