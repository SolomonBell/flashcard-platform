const {test} = require('node:test');
const assert = require('node:assert/strict');
const grade = require('../api/grade');
const generate = require('../api/generate-deck');
const check = require('../server/checkAI');
const body = {promptFront:'Capital of France?',expectedAnswer:'Paris',userAnswer:'Paris city'};
async function request(handler=grade, payload=body, token='Bearer test') {
  const res = {setHeader(){},status(code){this.code=code;return this},json(value){this.value=value}};
  await handler({method:'POST',headers:{authorization:token},body:payload},res);
  return res;
}
let user, answer, calls;
test.beforeEach(()=>{
  process.env.ANTHROPIC_API_KEY = 'dummy';
  process.env.AI_ALLOWED_EMAILS = 'test@example.org';
  user = {id:'test',email:'test@example.org',email_confirmed_at:'2026'};
  answer = {correct:true,feedback:''};
  calls = [];
  global.fetch = async (url,opts)=>{
    calls.push(url);
    if (url.endsWith('/auth/v1/user')) return Response.json(user);
    if (url.includes('/v1/models/')) return Response.json({id:'sample'});
    return Response.json({stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(answer)}]});
  };
});
test('metadata check does not call messages',async()=>{
  await check();
  assert.equal(calls.length,1);
  assert.match(calls[0],/^https:\/\/api\.anthropic\.com\/v1\/models\//);
});
test('metadata check rejects invalid credentials',async()=>{
  global.fetch = async()=>new Response('',{status:401});
  await assert.rejects(check,/401/);
});
test('missing credentials and missing configuration stop before network',async()=>{
  assert.equal((await request(grade,body,'')).code,401);
  delete process.env.AI_ALLOWED_EMAILS;
  assert.equal((await request()).code,503);
  assert.equal(calls.length,0);
});
test('unconfirmed and unlisted accounts cannot use credits',async()=>{
  user.email_confirmed_at=null;
  assert.equal((await request()).code,403);
  user.email_confirmed_at='2026';
  user.email='other@example.org';
  assert.equal((await request()).code,403);
  assert.ok(calls.every(url=>url.endsWith('/auth/v1/user')));
});
test('valid grade and malformed grade',async()=>{
  assert.deepEqual((await request()).value,answer);
  answer.correct='false';
  assert.equal((await request()).code,502);
});
test('PDF limit, valid cards and invalid cards',async()=>{
  assert.equal((await request(generate,{text:'a'.repeat(40001)})).code,400);
  assert.equal(calls.length,0);
  answer={cards:[{front:'Q',back:'A'}]};
  assert.equal((await request(generate,{text:'notes'})).value.cards[0].front,'Q');
  answer.cards[0].front='';
  assert.equal((await request(generate,{text:'notes'})).code,502);
});
test('identical answers bypass AI',async()=>{
  const {gradeLongAnswer}=await import('../src/aiGrader.js');
  assert.equal((await gradeLongAnswer({...body,userAnswer:' Paris '})).correct,true);
  assert.equal(calls.length,0);
});
test('no duplicate or placeholder choices',async()=>{
  const {buildMCOptions}=await import('../src/study/study.js');
  const cards=['A & B','a & b','C','c '].map((back,id)=>({id,back}));
  const options=buildMCOptions(cards[0],cards);
  assert.equal(options.length,2);
  assert.equal(options.find(o=>o.isCorrect).text,'A &amp; B');
});
test('family domain and individual exceptions apply to both AI routes', async()=>{
  process.env.AI_ALLOWED_EMAILS = ' @Family.example, guest@example.org, other@example.net ';
  for (const [email,confirmed,expected] of [
    ['New@FAMILY.example',true,200],
    ['guest@example.org',true,200],
    ['other@example.net',true,200],
    ['guest2@example.org',true,403],
    ['new@family.example',false,403],
    ['new@sub.family.example',true,403],
    ['new@notfamily.example',true,403],
    ['new@family.example.invalid',true,403],
    ['bad@x@family.example',true,403],
    ['@family.example',true,403],
    [null,true,403],
  ]) {
    user = {id:'mock-'+email,email,email_confirmed_at:confirmed?'2026':null};
    calls=[];
    answer={correct:true,feedback:''};
    assert.equal((await request()).code,expected);
    answer={cards:[{front:'Q',back:'A'}]};
    assert.equal((await request(generate,{text:'notes'})).code,expected);
    if(expected===403) assert.ok(calls.every(url=>url.endsWith('/auth/v1/user')));
  }
});
test('short grade and PDF requests use bounded outputs without extra fields',async()=>{
  const requests=[];
  user.id='budget-test';
  const mock=global.fetch;
  global.fetch=async(url,opts)=>{
    if (url.endsWith('/messages')) requests.push(JSON.parse(opts.body));
    return mock(url,opts);
  };
  await request(grade,{...body,history:'never sent'});
  answer={cards:[{front:'Q',back:'A'}]};
  for (const text of ['short notes','a'.repeat(40000)]) {
    assert.equal((await request(generate,{text})).code,200);
  }
  assert.deepEqual(requests.map(x=>x.max_tokens),[64,232,1744]);
  for (const x of requests) {
    assert.equal(x.thinking.type,'disabled');
    assert.equal(x.output_config.effort,'low');
    assert.equal(x.messages.length,1);
    assert.ok(!JSON.stringify(x).includes('never sent'));
  }
});
test('truncated grades fail without retry or incorrect mark',async()=>{
  const mock=global.fetch;
  let sent=0;
  global.fetch=async(url,opts)=>{
    if (!url.endsWith('/messages')) return mock(url,opts);
    sent++;
    return Response.json({stop_reason:'max_tokens',content:[]});
  };
  assert.equal((await request()).code,502);
  assert.equal(sent,1);
});
