const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../main/resources/META-INF/resources/auth-service.js'),'utf8');
function harness(initial={}, responder, {local={}, windowProps={}}={}) {
 const store=new Map(Object.entries(initial)), localStore=new Map(Object.entries(local)), navigations=[];let refreshes=0;
 const listeners={};
 const window={location:{origin:'http://localhost:8080',pathname:'/profile/profile.html',search:'',hash:'',replace:u=>navigations.push(u)},addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn),...windowProps};
 const fetch=async(url,opts)=> {
  if(url==='/api/config/public') return {ok:true,json:async()=>({keycloakIssuer:'http://localhost:8000/realms/partyhub'})};
  if(opts?.body?.get?.('grant_type')==='refresh_token'){refreshes++;await new Promise(r=>setTimeout(r,10));return {ok:true,json:async()=>({access_token:'fresh',refresh_token:'rotated',expires_in:300})};}
  if(responder) return responder(url,opts);
  throw Error('Unexpected fetch '+url);
 };
 vm.runInNewContext(source,{window,fetch,sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},localStorage:{getItem:k=>localStore.get(k)??null,setItem:(k,v)=>localStore.set(k,String(v)),removeItem:k=>localStore.delete(k)},crypto:webcrypto,URL,URLSearchParams,TextEncoder,Uint8Array,FormData,Headers,Date,console,btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary')});
 return {auth:window.authService,window,store,localStore,navigations,fire:(type,event)=>(listeners[type]||[]).forEach(fn=>fn(event)),get refreshes(){return refreshes}};
}
(async()=>{
 for (const redirectTo of ['https://evil.example', '//evil.example', '/\\evil.example', '/\n/evil.example']) {
  const safe=harness();await safe.auth.login({redirectTo});
  assert.equal(JSON.parse(safe.store.get('partyhub_oidc_transaction')).redirectTo,'/index.html');
 }
 const internal=harness();await internal.auth.login({redirectTo:'/profile/profile.html?id=2#bio'});
 assert.equal(JSON.parse(internal.store.get('partyhub_oidc_transaction')).redirectTo,'/profile/profile.html?id=2#bio');
 const corrupt=harness({'partyhub_oidc_transaction':'{bad json'});await corrupt.auth.init();assert.equal(corrupt.auth.isLoggedIn(),false);

 const h=harness({'partyhub_keycloak_session':JSON.stringify({accessToken:'expired',refreshToken:'original',expiresAt:1}), 'partyhub_current_user':JSON.stringify({id:1})});
 await h.auth.init();assert.equal(h.refreshes,1);await Promise.all([h.auth.updateToken(1000),h.auth.updateToken(1000),h.auth.updateToken(1000)]);assert.equal(h.refreshes,2);h.store.set('partyhub_keycloak_session',JSON.stringify({accessToken:'expired',refreshToken:'original',expiresAt:1}));await h.auth.init();assert.equal(h.refreshes,3);
 h.auth.logout();assert.equal(h.auth.isLoggedIn(),false);assert.equal(new URL(h.navigations.at(-1)).searchParams.get('post_logout_redirect_uri'),'http://localhost:8080/index.html');
 const r=harness();await r.auth.init();await Promise.all([r.auth.register(),r.auth.register()]);assert.equal(r.navigations.length,1);assert.equal(new URL(r.navigations[0]).searchParams.get('redirect_uri'),'http://localhost:8080/auth/callback.html');
 const t=harness();await t.auth.init();t.window.location.search='?code=untrusted&state=missing';await t.auth.handleCallback();assert.deepEqual(t.navigations,['/register_login/login/login.html']);assert.equal(t.auth.isLoggedIn(),false);
 const expired=harness({'partyhub_oidc_transaction':JSON.stringify({state:'s',nonce:'n',codeVerifier:'v',redirectTo:'/notifications/notifications.html',createdAt:Date.now()})});
 expired.window.location.search='?error=temporarily_unavailable&error_description=authentication_expired&state=s';
 await expired.auth.handleCallback();assert.equal(expired.navigations.length,1);const retryUrl=new URL(expired.navigations[0]);assert.equal(retryUrl.pathname,'/realms/partyhub/protocol/openid-connect/auth');assert.equal(JSON.parse(expired.store.get('partyhub_oidc_transaction')).redirectTo,'/notifications/notifications.html');
 const looping=harness({'partyhub_oidc_transaction':JSON.stringify({state:'s2',nonce:'n',codeVerifier:'v',redirectTo:'/index.html',createdAt:Date.now(),expiredRetry:true})});
 looping.window.location.search='?error=temporarily_unavailable&error_description=authentication_expired&state=s2';
 await assert.rejects(looping.auth.handleCallback());assert.equal(looping.navigations.length,0);
 const restored=harness();await restored.auth.login();restored.fire('pageshow',{persisted:true});await restored.auth.login();assert.equal(restored.navigations.length,2);

 const deletionPath='/settings/delete-account.html?confirm=1';
 const retry=harness();
 await retry.auth.login({redirectTo:deletionPath,prompt:'select_account',maxAge:0,reauthenticateGoogle:true});
 const retryCallback=harness(Object.fromEntries(retry.store));
 const state=JSON.parse(retry.store.get('partyhub_oidc_transaction')).state;
 retryCallback.window.location.search='?error=temporarily_unavailable&error_description=authentication_expired&state='+state;
 await retryCallback.auth.handleCallback();
 const params=new URL(retryCallback.navigations[0]).searchParams;
 assert.equal(params.get('prompt'),'select_account');
 assert.equal(params.get('max_age'),'0');
 assert.equal(params.get('kc_idp_hint'),'google');

 for (const [pending,redirectTo] of [[true,'/profile/profile.html'],[false,'/profile/profile.html'],[true,deletionPath]]) {
  const transaction={state:'s',nonce:'n',codeVerifier:'v',redirectTo,createdAt:Date.now()};
  const callback=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url) => ({ok:true,json:async()=>url.endsWith('/token')
   ? {access_token:'access',expires_in:300,id_token:'x.'+Buffer.from(JSON.stringify({nonce:'n'})).toString('base64url')+'.x'}
   : {id:1,profileConfirmationPending:pending}}));
  callback.window.location.pathname='/auth/callback.html';
  callback.window.location.search='?code=c&state=s';
  await callback.auth.handleCallback();
  assert.deepEqual(callback.navigations,[pending && redirectTo!==deletionPath?'/settings/confirm-name.html':redirectTo]);
 }
 const cached=harness({'partyhub_keycloak_session':JSON.stringify({accessToken:'access',expiresAt:Date.now()+300000}), 'partyhub_current_user':JSON.stringify({id:1,profileConfirmationPending:true})});
 assert.equal(await cached.auth.init(),false);
 assert.ok(cached.navigations.length > 0);
 assert.ok(cached.navigations.every(url => url === '/settings/confirm-name.html'));
 cached.store.set('partyhub-name-deferred-1','true'); cached.navigations.length=0;
 assert.equal(await cached.auth.init(),true);assert.equal(cached.navigations.length,0);
 // Admin accounts: no /api/users/me call (it would be refused and end the session), straight to the admin area.
 const jwt=claims=>'x.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.x';
 const adminToken=jwt({realm_access:{roles:['admin','offline_access']}});
 for (const [redirectTo, expected] of [['/profile/profile.html','/admin/admin.html'],['/admin/admin.html?tab=users','/admin/admin.html?tab=users']]) {
  const transaction={state:'s',nonce:'n',codeVerifier:'v',redirectTo,createdAt:Date.now()};
  const adminCallback=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url) => {
   if(!url.endsWith('/token')) throw Error('Admin login must not call '+url);
   return {ok:true,json:async()=>({access_token:adminToken,expires_in:300,id_token:jwt({nonce:'n'})})};
  });
  adminCallback.window.location.pathname='/auth/callback.html';
  adminCallback.window.location.search='?code=c&state=s';
  await adminCallback.auth.handleCallback();
  assert.deepEqual(adminCallback.navigations,[expected]);
  assert.equal(adminCallback.auth.isAdmin(),true);
  assert.equal(adminCallback.auth.isLoggedIn(),true);
 }
  // Keycloak's action result (e.g. a new authenticator) reaches the admin page.
 const actionCallback=harness({'partyhub_oidc_transaction':JSON.stringify({state:'s',nonce:'n',codeVerifier:'v',redirectTo:'/admin/admin.html?tab=settings',createdAt:Date.now()})},
  async (url) => String(url).includes('/api/') ? {ok:false,json:async()=>({})} : {ok:true,json:async()=>({access_token:adminToken,expires_in:300,id_token:jwt({nonce:'n'})})});
 actionCallback.window.location.pathname='/auth/callback.html';actionCallback.window.location.search='?code=c&state=s&kc_action_status=success';
 await actionCallback.auth.handleCallback();
 assert.deepEqual(actionCallback.navigations,['/admin/admin.html?tab=settings&kc_action_status=success']);
 const adminSession={'partyhub_keycloak_session':JSON.stringify({accessToken:adminToken,expiresAt:Date.now()+300000})};
 const adminOnApp=harness(adminSession);
 assert.equal(await adminOnApp.auth.init(),false);
 assert.ok(adminOnApp.navigations.length > 0 && adminOnApp.navigations.every(url => url === '/admin/admin.html'));
 const adminOnAdmin=harness(adminSession);adminOnAdmin.window.location.pathname='/admin/admin.html';
 assert.equal(await adminOnAdmin.auth.init(),true);assert.equal(adminOnAdmin.navigations.length,0);
 assert.equal(await adminOnAdmin.auth.getCurrentUser(),null);
 const partyUser=harness({'partyhub_keycloak_session':JSON.stringify({accessToken:jwt({realm_access:{roles:['offline_access']}}),expiresAt:Date.now()+300000}),'partyhub_current_user':JSON.stringify({id:1})});
 assert.equal(await partyUser.auth.init(),true);
 assert.equal(partyUser.auth.isAdmin(),false);assert.equal(partyUser.auth.hasRealmRole('admin'),false);assert.equal(partyUser.navigations.length,0);
 // Suspended accounts: a 403 ACCOUNT_SUSPENDED keeps the session and leads to the suspension page; other 403s sign out.
 const refusal=(body)=>({ok:false,status:403,clone(){return this},json:async()=>body});
 for (const [body, suspended] of [[{error:'ACCOUNT_SUSPENDED',durationLabel:'7 days'}, true], [{error:'forbidden'}, false]]) {
  const transaction={state:'s',nonce:'n',codeVerifier:'v',redirectTo:'/profile/profile.html',createdAt:Date.now()};
  const login=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url) => url.endsWith('/token')
   ? {ok:true,json:async()=>({access_token:jwt({realm_access:{roles:[]}}),expires_in:300,id_token:jwt({nonce:'n'})})}
   : refusal(body));
  login.window.location.pathname='/auth/callback.html';
  login.window.location.search='?code=c&state=s';
  await login.auth.handleCallback();
  if (suspended) {
   assert.equal(login.navigations.at(-1),'/suspended/suspended.html');
   assert.equal(login.auth.isLoggedIn(),true,'the suspension page needs the session');
  } else {
   assert.equal(login.auth.isLoggedIn(),false);
   assert.ok(!login.navigations.includes('/suspended/suspended.html'));
  }
 }
 const session={'partyhub_keycloak_session':JSON.stringify({accessToken:jwt({realm_access:{roles:[]}}),expiresAt:Date.now()+300000}),'partyhub_current_user':JSON.stringify({id:1})};
 const onApp=harness(session, async () => refusal({error:'ACCOUNT_SUSPENDED'}));
 await onApp.auth.init();
 const answer=await onApp.auth.apiCall('/api/parties');
 assert.equal(answer.status,403);
 assert.deepEqual(onApp.navigations,['/suspended/suspended.html']);
 const onSuspendedPage=harness(session, async () => refusal({error:'ACCOUNT_SUSPENDED'}));
 onSuspendedPage.window.location.pathname='/suspended/suspended.html';
 await onSuspendedPage.auth.init();
 await onSuspendedPage.auth.apiCall('/api/parties');
 assert.equal(onSuspendedPage.navigations.length,0,'no redirect loop on the suspension page');
 // ui_locales: the registry's Keycloak code of the active language; OIDC and PKCE parameters unchanged.
 const registry={languages:[{code:'en',keycloak:'en',status:'complete'},{code:'nb',keycloak:'no',status:'complete'},{code:'ko',keycloak:'ko',status:'incomplete'}]};
 const oidcParams=['client_id','response_type','scope','redirect_uri','state','nonce','code_challenge','code_challenge_method'];
 for (const start of ['login','register']) {
  const plain=harness();await plain.auth[start]();
  const nb=harness({},undefined,{windowProps:{PARTYHUB_LOCALE_REGISTRY:registry,partyhubI18n:{language:()=>'nb'}}});await nb.auth[start]();
  const a=new URL(plain.navigations[0]), b=new URL(nb.navigations[0]);
  assert.equal(a.searchParams.has('ui_locales'),false);
  assert.equal(b.searchParams.get('ui_locales'),'no',start);
  assert.equal(a.pathname,b.pathname);
  for (const name of oidcParams) assert.ok(b.searchParams.get(name),`${start} keeps ${name}`);
  for (const name of ['client_id','response_type','scope','redirect_uri','code_challenge_method']) assert.equal(b.searchParams.get(name),a.searchParams.get(name));
  const tx=JSON.parse(nb.store.get('partyhub_oidc_transaction'));
  assert.equal(b.searchParams.get('state'),tx.state);assert.equal(b.searchParams.get('nonce'),tx.nonce);
  assert.equal(b.searchParams.get('code_challenge'),Buffer.from(webcrypto.subtle?await webcrypto.subtle.digest('SHA-256',new TextEncoder().encode(tx.codeVerifier)):[]).toString('base64url'));
  assert.deepEqual([...b.searchParams.keys()].filter(k=>!a.searchParams.has(k)),['ui_locales']);
 }
 const reauth=harness({},undefined,{windowProps:{PARTYHUB_LOCALE_REGISTRY:registry,partyhubI18nBoot:{locale:'nb'}}});
 await reauth.auth.login({prompt:'login',maxAge:0,kcAction:'UPDATE_PASSWORD'});
 const reauthUrl=new URL(reauth.navigations[0]);
 assert.equal(reauthUrl.searchParams.get('ui_locales'),'no');assert.equal(reauthUrl.searchParams.get('prompt'),'login');assert.equal(reauthUrl.searchParams.get('kc_action'),'UPDATE_PASSWORD');
 const incomplete=harness({},undefined,{windowProps:{PARTYHUB_LOCALE_REGISTRY:registry,partyhubI18n:{language:()=>'ko'}}});await incomplete.auth.login();
 assert.equal(new URL(incomplete.navigations[0]).searchParams.has('ui_locales'),false,'only complete registry languages');

 // Post-login reconciliation: the guest choice goes to /sync, the answer becomes this account's cache.
 {
  const transaction={state:'s',nonce:'n',codeVerifier:'v',redirectTo:'/profile/profile.html',createdAt:Date.now()};
  const requests=[];
  const callback=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url,opts) => {
   requests.push({url,method:opts?.method||'GET',body:opts?.body});
   if(url.endsWith('/token')) return {ok:true,json:async()=>({access_token:'access',expires_in:300,id_token:jwt({nonce:'n'})})};
   if(url==='/api/users/me') return {ok:true,json:async()=>({id:5})};
   if(url==='/api/me/settings/language-region/sync') return {ok:true,json:async()=>({locale:'es',formatRegion:null,dateFormat:'ISO',timeFormat:null,numberRegion:null,weekStart:null})};
   throw Error('Unexpected '+url);
  }, {local:{partyhub_locale_guest:JSON.stringify({locale:'es',prefs:{}}),partyhub_locale_cache:JSON.stringify({userId:9,locale:'fr',prefs:{}})}});
  callback.window.location.pathname='/auth/callback.html';
  callback.window.location.search='?code=c&state=s';
  await callback.auth.handleCallback();
  const sync=requests.find(r=>r.url.endsWith('/sync'));
  assert.equal(sync.method,'POST');assert.deepEqual(JSON.parse(sync.body),{guestLocale:'es'});
  assert.deepEqual(JSON.parse(callback.localStore.get('partyhub_locale_cache')),{userId:5,locale:'es',prefs:{dateFormat:'ISO'}});
  assert.deepEqual(callback.navigations,['/profile/profile.html']);
  const failing=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url) => url.endsWith('/token')
   ? {ok:true,json:async()=>({access_token:'access',expires_in:300,id_token:jwt({nonce:'n'})})}
   : url.endsWith('/sync') ? {ok:false,status:503,json:async()=>({})} : {ok:true,json:async()=>({id:5})});
  failing.window.location.pathname='/auth/callback.html';failing.window.location.search='?code=c&state=s';
  await failing.auth.handleCallback();
  assert.deepEqual(failing.navigations,['/profile/profile.html'],'a failed sync never blocks the login');
  assert.equal(failing.localStore.has('partyhub_locale_cache'),false);
 }
 console.log('PASS: refresh rotation, stale init recheck, logout, single registration redirect, correct callback URI, foreign-tab callback recovery, second-tab expired login retry, history-restored login, ui_locales, post-login language sync');
})().catch(e=>{console.error(e);process.exitCode=1});
