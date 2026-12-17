'use strict';
const assert=require('node:assert/strict');
const {cherryRetryTiming}=require('./modules/timing.cjs');
const {cherryFacts}=require('./modules/match.cjs');
const now=1731000000000;
const at=(o={})=>{const e={statusCode:429,...o};return cherryRetryTiming(e,cherryFacts(e),now)};
const nested=(n)=>({message:'API error (429): '+JSON.stringify({error:n})});
const headers=h=>({responseHeaders:h});
const cases=[
  [nested({retry_after:35}),35000],[nested({retryAfterMs:'12345'}),12345],[nested({details:[{retryDelay:'1m30s'}]}),90000],
  [{message:'API error (429): {"error":{"retry_after":15}}'},15000],
  [{message:'too many requests, please retry after 35'},35000],[{message:'try again in 1 minute 30 seconds'},90000],[{message:'Please retry in 1 minute and 30 seconds.'},90000],
  [{message:'1 分 30 秒后重试'},90000],[{message:'请在 1小时20分钟15秒后重试'},4815000],
  [{message:'Retry-After: 1500ms'},1500],[{message:'Retry-After: 12.5 seconds'},12500],[{message:'Please try again in 1m30s.'},90000],
  [headers({'Retry-After':'3','RETRY-AFTER-MS':'3333','X-Rate-Limit-Reset-Requests':'10s'}),10000],
  [headers({'x-ratelimit-remaining-requests':'15','x-ratelimit-reset-requests':'12h','Retry-After':'5'}),5000],
  [headers({'Retry-After':new Date(now+75000).toUTCString()}),75000],[headers({'X-RateLimit-Reset':String(now/1000+45)}),45000],
  [headers(new Headers({'x-ratelimit-reset-tokens':'2m 300ms'})),120300],[headers({'x-rate-limit-reset':String(now+60001)}),60001],
  [{data:{error:{details:[{retryDelay:{seconds:'18',nanos:1}}]}}},18001],[{data:{error:{reset_at:new Date(now+93012).toISOString()}}},93012],
  [{message:'retry after 12 tokens'},0],[{message:'random number 973 seconds'},0],[{message:'Retry after 90 minutes'},5400000],
  [{message:'API error (429): not-json'},0],[{message:'too many requests',requestBodyValues:{retry_after:12000},headers:{'Retry-After':900}},0],
  [{message:'upstream busy, retry in 4.2s',responseHeaders:{'Retry-After':'12'}},12000],[{responseBody:'{"error":{"retry_after":42}}'},42000],
  [{statusCode:503,message:'upstream busy, retry in 17 seconds'},17000],[{message:'try again in 2m0.5s'},120500]
];
for(const [sample,expected] of cases)assert.equal(at(sample).floor,expected,JSON.stringify(sample));
const cycle={};cycle.cause=cycle;assert.equal(at(cycle).floor,0);
assert.equal(at(headers({'X-RateLimit-Scope':'api-key'})).keyOnly,true);
assert.equal(at({...headers({'X-RateLimit-Scope':'api-key'}),message:'shared account'}).keyOnly,false);
console.log('Duration and scope fixtures PASS',cases.length+3);
