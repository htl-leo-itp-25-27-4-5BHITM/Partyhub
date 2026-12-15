const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'../..');
const tagScript=path.join(root,'scripts/keycloak-image-tag.sh'),render=path.join(root,'scripts/render-k8s.sh');

/** A small repository with the files of the Keycloak image. */
function repository() {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'keycloak-tag-'));
  const git=(...args)=>execFileSync('git',['-c','user.name=t','-c','user.email=t@example.test','-c','commit.gpgsign=false',...args],{cwd:dir,stdio:'pipe'});
  const write=(file,text)=>{fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),text);git('add','-A');git('commit','-qm',file);};
  git('init','-q');
  write('Dockerfile.keycloak','FROM x');write('keycloak/providers/a.java','a');write('keycloak/themes/t.css','t');write('keycloak/realm-staging.json','{}');
  return {dir,write,tag:(...args)=>execFileSync(tagScript,args,{cwd:dir,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim()};
}

// Keycloak runs with one replica and the Recreate strategy: every changed pod template means no sign-in for minutes.
test('the Keycloak tag changes only with the files of its image',()=>{
  const repo=repository();
  try {
    const first=repo.tag();
    assert.match(first,/^kc-[0-9a-f]{12}$/);
    repo.write('src/App.java','new');repo.write('keycloak/realm-dev.json','{"dev":true}');
    assert.equal(repo.tag(),first,'other files do not restart Keycloak');
    for (const file of ['Dockerfile.keycloak','keycloak/providers/a.java','keycloak/themes/new.css','keycloak/realm-staging.json']) {
      const before=repo.tag();
      repo.write(file,'changed '+file);
      assert.notEqual(repo.tag(),before,file);
    }
    const root=execFileSync('git',['rev-list','--max-parents=0','HEAD'],{cwd:repo.dir,encoding:'utf8'}).trim();
    assert.throws(()=>repo.tag(root),/missing/,'an incomplete commit is refused');
  } finally { fs.rmSync(repo.dir,{recursive:true}); }
});

test('the deployed realm excludes the backend test client',()=>{
  const realm=JSON.parse(fs.readFileSync(path.join(root,'keycloak/realm-staging.json'),'utf8'));
  assert.ok(!realm.clients.some(client=>client.clientId==='backend-test'));
});

test('the files listed for the tag are the ones the Dockerfile copies',()=>{
  const copied=[...fs.readFileSync(path.join(root,'Dockerfile.keycloak'),'utf8').matchAll(/^COPY (?!--from)(\S+)/gm)].map(m=>m[1]);
  assert.ok(copied.length>=3);
  for (const source of copied) assert.ok(['keycloak/providers','keycloak/themes','keycloak/realm-staging.json'].some(p=>source.startsWith(p)),source);
});

test('a backend-only deployment leaves the Keycloak manifest unchanged',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'k8s-'));
  const run=(name,backend,keycloak)=>{execFileSync(render,[path.join(dir,name),backend,keycloak],{stdio:'pipe'});return f=>fs.readFileSync(path.join(dir,name,f),'utf8');};
  try {
    const a=run('a','aaaaaaa','kc-1'),b=run('b','bbbbbbb','kc-1'),c=run('c','bbbbbbb','kc-2');
    assert.equal(a('keycloak.yaml'),b('keycloak.yaml'));
    assert.notEqual(a('quarkus.yaml'),b('quarkus.yaml'));
    assert.notEqual(b('keycloak.yaml'),c('keycloak.yaml'));
    assert.match(c('keycloak.yaml'),/partyhub-keycloak:kc-2\n/);
    assert.match(c('quarkus.yaml'),/partyhub-backend:bbbbbbb\n/);
    assert.throws(()=>run('d','x|e id','kc-1'));
  } finally { fs.rmSync(dir,{recursive:true}); }
});

for (const name of ['dev', 'staging']) {
  test(`${name} issues the API audience only for browser and iOS access tokens`, () => {
    const realm = JSON.parse(fs.readFileSync(path.join(root, 'keycloak', `realm-${name}.json`), 'utf8'));
    const clients = realm.clients.filter(client => client.protocolMappers?.some(mapper =>
      mapper.protocolMapper === 'oidc-audience-mapper' &&
      mapper.config['included.custom.audience'] === 'partyhub-api' &&
      mapper.config['access.token.claim'] === 'true' &&
      mapper.config['id.token.claim'] === 'false'));
    assert.deepEqual(clients.map(client => client.clientId).sort(), ['frontend', 'partyhub-ios']);
    for (const client of clients) {
      assert.equal(client.publicClient, true);
      assert.equal(client.serviceAccountsEnabled, false);
      assert.equal(client.directAccessGrantsEnabled, false);
      assert.equal(client.attributes['pkce.code.challenge.method'], 'S256');
    }
  });
}
