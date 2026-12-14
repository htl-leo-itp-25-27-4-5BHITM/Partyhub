const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {pbkdf2Sync}=require('node:crypto');
const path=require('node:path');
for(const file of ['realm-dev.json','realm-staging.json']) {
  test(`${file} fixtures can be imported under the configured password policy`,()=>{
    const realm=JSON.parse(fs.readFileSync(path.join(__dirname,'../../keycloak',file),'utf8'));
    const minimum=Number(realm.passwordPolicy?.match(/length\((\d+)\)/)?.[1]||0);
    for(const user of realm.users||[]) for(const credential of user.credentials||[]) {
      if(credential.type!=='password'||typeof credential.value!=='string')continue;
      assert.ok(credential.value.length>=minimum,`${user.username}: below configured password length`);
      if(realm.passwordPolicy?.includes('notUsername'))assert.notEqual(credential.value,user.username,`${user.username}: password violates notUsername`);
    }
  });
}

test('realm imports reserve realm administration for the human admin fixture',()=>{
  for(const file of ['realm-dev.json','realm-staging.json']) {
    const realm=JSON.parse(fs.readFileSync(path.join(__dirname,'../../keycloak',file),'utf8'));
    const admins=realm.users.filter(user=>
      user.clientRoles?.['realm-management']?.includes('realm-admin'));
    assert.deepEqual(admins.map(user=>user.username),['admin'],file);
    assert.equal(admins[0].enabled,true);
    // Locally admin/admin also opens the dashboard for convenience; deployed realms keep the two apart.
    if(file==='realm-staging.json') assert.ok(!admins[0].realmRoles?.includes('admin'));
    assert.equal(admins[0].serviceAccountClientId,undefined);
    if(file==='realm-staging.json') {
      const [credential]=admins[0].credentials;
      const {algorithm,hashIterations}=JSON.parse(credential.credentialData);
      const {salt,value}=JSON.parse(credential.secretData);
      assert.equal(algorithm,'pbkdf2-sha256');
      assert.equal(pbkdf2Sync('admin',Buffer.from(salt,'base64'),hashIterations,32,'sha256').toString('base64'),value);
      assert.match(realm.passwordPolicy,/length\(8\).*notUsername/);
    }
  }
});

test('the PartyHub dashboard admin is a separate account without Keycloak administration',()=>{
  const read=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'../../keycloak',file),'utf8'));
  const dashboardAdmins=realm=>realm.users.filter(user=>user.realmRoles?.includes('admin'));
  const dev=dashboardAdmins(read('realm-dev.json'));
  // Local only: the Keycloak admin (admin/admin) may also open the dashboard.
  assert.deepEqual(dev.map(user=>user.username),['admin','partyhub-admin']);
  assert.equal(dev.find(user=>user.username==='partyhub-admin').clientRoles,undefined,
    'no Keycloak administration for the dedicated dashboard admin');
  // Deployed realms must not ship a dashboard admin with a password from the repository:
  // the role is assigned by hand to an account with its own password and OTP.
  assert.deepEqual(dashboardAdmins(read('realm-staging.json')),[]);
});
