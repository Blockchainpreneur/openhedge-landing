import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const source=await readFile(new URL('../dist/main.js',import.meta.url),'utf8');
const split=source.match(/^  split\(c\) \{[\s\S]*?^  \}/m)[0];

test('the stable closing headline keeps its text while the card enters the viewport',()=>{
  const sentence='Meet the agent for your money.';
  let writes=0,value=sentence;
  const node=()=>({style:{},append(){},appendChild(){},setAttribute(){}});
  const head={...node(),hasAttribute:name=>name==='data-stable',
    get textContent(){return value},set textContent(text){writes++;value=text}};
  const context={document:{createElement:node,createTextNode:node}};
  vm.runInNewContext(split.replace('  split(c)','this.split=function(c)')+';',context);
  const card={head,el:{id:'access',style:{setProperty(){}}},split:false};
  context.split(card);
  assert.equal(head.textContent,sentence);
  assert.equal(writes,0);
  assert.equal(card.split,true);
});
