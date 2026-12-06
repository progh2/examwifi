const assert=require('node:assert/strict');
const {test}=require('node:test');
const {allowedGoogleAccount}=require('../functions/auth-gate.cjs');
const emails='first@example.org,second@example.org';
const event=(email, emailVerified=true, providerId='google.com')=>({data:{email,emailVerified},credential:{providerId}});
test('only listed verified Google emails are accepted',()=>{
  assert.equal(allowedGoogleAccount(event('first@example.org'),emails),true);
  assert.equal(allowedGoogleAccount(event('second@example.org'),emails),true);
  assert.equal(allowedGoogleAccount(event('THIRD@example.org'),emails),false);
  assert.equal(allowedGoogleAccount(event('first@example.org'),''),false);
  assert.equal(allowedGoogleAccount(event('first@example.org',false),emails),false);
  assert.equal(allowedGoogleAccount(event('first@example.org',true,'password'),emails),false);
  assert.equal(allowedGoogleAccount({data:{email:'first@example.org',emailVerified:true}},emails),false);
});
