const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../..');
const theme=path.join(root,'keycloak/themes/partyhub');

// KC_SPI_THEME_DEFAULT=partyhub makes the theme the default for every theme type. A missing type makes
// Keycloak fail with HTTP 500, which broke the account console and the admin console.
test('the default theme provides every theme type Keycloak serves',()=>{
  const usesDefault=['docker-compose.yaml','k8s/keycloak.yaml'].every(file=>
    /KC_SPI_THEME_DEFAULT[\s\S]{0,40}partyhub/.test(fs.readFileSync(path.join(root,file),'utf8')));
  assert.ok(usesDefault,'partyhub is the default theme locally and in the cluster');
  for(const type of ['login','email','account','admin']) {
    assert.ok(fs.existsSync(path.join(theme,type,'theme.properties')),`${type}/theme.properties`);
  }
  const parent=type=>fs.readFileSync(path.join(theme,type,'theme.properties'),'utf8').match(/^parent=(.+)$/m)?.[1];
  assert.equal(parent('account'),'keycloak.v3');
  assert.equal(parent('admin'),'keycloak.v2');
});
