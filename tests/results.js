const assert = require('node:assert/strict');
global.window = global;
require('../sports.js');
require('../table-tennis.js');
require('../results.js');
let clock = 100;
const roster = ['p1','p2','p3','p4','ref'].map(id=>({id,name:id,r0:1500,w0:0,l0:0}));
const data = {epoch:0,players:roster,matches:[],bin:[],log:[]};
const match = {a:['p1'],b:['p2'],g:'11-6,12-10',bo:3,tg:11};
function apply(pid,kind,body,id='vote',scorer=false) {
  return Results.process(data,{pid,scorer},{pid,kind,at:{toMillis:()=>++clock},
    body:JSON.stringify({epoch:0,...body})},id);
}
assert(!apply('ref','score',match,'m'));
assert(!apply('ref','score',{...match,b:match.a},'m',true));
assert(!apply('ref','score',{...match,g:'11-10,11-8'},'m',true));
assert(apply('ref','score',match,'m',true));
assert(!apply('ref','score',match,'m',true));
TableTennis.recompute(data);
assert.equal(roster[0].rating,1516);
const m = data.matches[0];
const vote = {id:m.id,g:m.g,revision:0};
assert(!apply('ref','confirm',vote));
assert(!apply('p1','confirm',{...vote,epoch:99}));
assert(!apply('p1','confirm',{...vote,g:'11-1,11-2'}));
assert(apply('p1','confirm',vote,'v1'));
assert(apply('p2','confirm',vote,'v2'));
assert.equal(Results.status(m),'Confirmed');
assert(apply('p1','dispute',vote,'v3'));
TableTennis.recompute(data);
assert.equal(roster[0].rating,1500);
assert.equal(roster[1].rating,1500);
assert(!apply('p1','confirm',vote));
assert(apply('ref','score',{...match,a:['p1','p3'],b:['p2','p4']},'dbl',true));
TableTennis.recompute(data);
assert.equal(roster[2].rating,1516);
assert.equal(roster[3].rating,1484);
console.log('Result and rating checks passed');
