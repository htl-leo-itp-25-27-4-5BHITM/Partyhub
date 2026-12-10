const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const source=fs.readFileSync(require('node:path').join(__dirname,'../../main/resources/META-INF/resources/auth-service.js'),'utf8');
function harness(initial={}, responder) {
 const store=new Map(Object.entries(initial)), navigations=[];let refreshes=0;
 const listeners={};
 const window={location:{origin:'http://localhost:8080',pathname:'/profile/profile.html',search:'',hash:'',replace:u=>navigations.push(u)},addEventListener:(type,fn)=>(listeners[type]??=[]).push(fn)};
 const fetch=async(url,opts)=> {
  if(url==='/api/config/public') return {ok:true,json:async()=>({keycloakIssuer:'http://localhost:8000/realms/partyhub'})};
  if(opts?.body?.get('grant_type')==='refresh_token'){refreshes++;await new Promise(r=>setTimeout(r,10));return {ok:true,json:async()=>({access_token:'fresh',refresh_token:'rotated',expires_in:300})};}
  if(responder) return responder(url,opts);
  throw Error('Unexpected fetch '+url);
 };
 vm.runInNewContext(source,{window,fetch,sessionStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v),removeItem:k=>store.delete(k)},localStorage:{removeItem(){}},crypto:webcrypto,URL,URLSearchParams,TextEncoder,Uint8Array,FormData,Headers,Date,console,btoa:s=>Buffer.from(s,'binary').toString('base64'),atob:s=>Buffer.from(s,'base64').toString('binary')});
 return {auth:window.authService,window,store,navigations,fire:(type,event)=>(listeners[type]||[]).forEach(fn=>fn(event)),get refreshes(){return refreshes}};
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

 for (const pending of [true, false]) {
  const transaction={state:'s',nonce:'n',codeVerifier:'v',redirectTo:'/profile/profile.html',createdAt:Date.now()};
  const callback=harness({'partyhub_oidc_transaction':JSON.stringify(transaction)}, async (url) => ({ok:true,json:async()=>url.endsWith('/token')
   ? {access_token:'access',expires_in:300,id_token:'x.'+Buffer.from(JSON.stringify({nonce:'n'})).toString('base64url')+'.x'}
   : {id:1,profileConfirmationPending:pending}}));
  callback.window.location.pathname='/auth/callback.html';
  callback.window.location.search='?code=c&state=s';
  await callback.auth.handleCallback();
  assert.deepEqual(callback.navigations,[pending?'/settings/confirm-name.html':'/profile/profile.html']);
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
 console.log('PASS: refresh rotation, stale init recheck, logout, single registration redirect, correct callback URI, foreign-tab callback recovery, second-tab expired login retry, history-restored login');
})().catch(e=>{console.error(e);process.exitCode=1});
