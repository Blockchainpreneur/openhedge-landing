import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../dist/app.mjs',import.meta.url),'utf8');
const sticky=source.slice(source.indexOf('const mobileFund ='),source.indexOf('\nfunction openDialog'));

test('the floating CTA stays off the closing card even before its own CTA enters the viewport',()=>{
  const bar={hidden:false},closing={id:'access'},cta={};
  let callback;const observed=new Set();
  class IntersectionObserver {
    constructor(fn){callback=fn}
    observe(node){observed.add(node)}
  }
  vm.runInNewContext(sticky,{window:{IntersectionObserver},IntersectionObserver,
    document:{querySelector:selector=>selector==='.mobile-fund-bar'?bar:closing,querySelectorAll:()=>[cta]}});
  const emit=(target,isIntersecting,intersectionRatio)=>callback([{target,isIntersecting,intersectionRatio}].filter(entry=>observed.has(entry.target)));
  emit(closing,true,.08);assert.equal(bar.hidden,true);
  emit(closing,false,0);assert.equal(bar.hidden,false);
  emit(cta,true,.9);assert.equal(bar.hidden,true);
});
