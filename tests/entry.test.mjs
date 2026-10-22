import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
const html=await readFile(new URL('../dist/index.html',import.meta.url),'utf8');
const entry=html.match(/<script id="landing-entry">([\s\S]*?)<\/script>/)?.[1];

function enter(hash) {
  const location={hash,pathname:'/',search:'?ref=launch'};
  const state={existing:'keep'};
  const history={state,scrollRestoration:'auto',replaceState(newState,title,url){this.state=newState;this.url=url;location.hash=''}};
  vm.runInNewContext(entry||'',{history,location});
  return {history,location,state};
}

test('fresh entry and reload discard a previous section while retaining query and history state',()=>{
  for(const hash of ['#gpu','#models','#agents']) {
    const {history,location,state}=enter(hash);
    assert.equal(location.hash,'');assert.equal(history.url,'/?ref=launch');
    assert.equal(history.state,state);assert.equal(history.scrollRestoration,'manual');
  }
});
test('bare entry disables native scroll restoration before the feed can be laid out',()=>{
  const {history}=enter('');assert.equal(history.scrollRestoration,'manual');
  assert.ok(html.indexOf('id="landing-entry"')<html.indexOf('<body>'));
});
