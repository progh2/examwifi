'use strict';

function allowedGoogleAccount(event, allowList) {
  const email = event?.data?.email;
  const provider = event?.credential?.providerId ?? event?.additionalUserInfo?.providerId;
  if (provider !== 'google.com' || event?.data?.emailVerified !== true || typeof email !== 'string') return false;
  const allowed = new Set(String(allowList ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
  return allowed.has(email.toLowerCase());
}

module.exports = {allowedGoogleAccount};
