// Apps Script V8. Run alexaCheckRoutines from the editor before sending a command.
// Script properties: ALEXA_REFRESH_TOKEN, ALEXA_HOME_ROUTINE, ALEXA_AWAY_ROUTINE.
// Set ALEXA_ECHO_NAME only if a routine needs an explicitly selected Echo.
// Protocol reference: https://github.com/thorsten-gehrig/alexa-remote-control

function alexaCheckRoutines() {
  const session = alexaSession_();
  const routines = alexaRoutines_(session);
  console.log(JSON.stringify(routines.map(routine => ({
    name: routine.name || '',
    enabled: routine.status !== 'DISABLED',
  }))));
}

function alexaTestHome() {
  console.log(JSON.stringify(alexaRunPresenceRoutine_('first_home')));
}

function alexaTestAway() {
  console.log(JSON.stringify(alexaRunPresenceRoutine_('all_away')));
}

function alexaRunPresenceRoutine_(event) {
  const property = { first_home: 'ALEXA_HOME_ROUTINE', all_away: 'ALEXA_AWAY_ROUTINE' }[event];
  if (!property) throw new Error(presenceOutputText_("alexa.unsupportedEvent"));
  const name = PropertiesService.getScriptProperties().getProperty(property)?.trim();
  if (!name) return { skipped: true };
  const session = alexaSession_();
  const matches = alexaRoutines_(session).filter(routine => routine.name === name);
  if (matches.length !== 1) throw new Error(presenceOutputText_("alexa.routineMatch"));
  const routine = matches[0];
  if (!routine.sequence || routine.status === 'DISABLED') {
    throw new Error(presenceOutputText_("alexa.invalidRoutine"));
  }

  const sequence = alexaSequence_(session, routine.sequence);
  alexaRequest_('https://alexa.amazon.co.jp/api/behaviors/preview', {
    method: 'post',
    contentType: 'application/json',
    headers: alexaHeaders_(session),
    payload: JSON.stringify({
      behaviorId: routine.automationId,
      sequenceJson: JSON.stringify(sequence),
      status: 'ENABLED',
    }),
  }, presenceOutputText_("alexa.runRoutine"));
  return { requestAccepted: true, routine: name };
}

function alexaSequence_(session, sequence) {
  const serialized = JSON.stringify(sequence);
  const pattern = /ALEXA_CURRENT_DEVICE_TYPE|ALEXA_CURRENT_DSN|ALEXA_CUSTOMER_ID/g;
  if (!pattern.test(serialized)) return sequence;

  const echoName = alexaProperty_('ALEXA_ECHO_NAME');
  const response = alexaRequest_('https://alexa.amazon.co.jp/api/devices-v2/device?cached=false', {
    headers: alexaHeaders_(session),
  }, presenceOutputText_("alexa.getEcho"));
  const devices = alexaJson_(response, presenceOutputText_("alexa.getEcho")).devices;
  const matches = (Array.isArray(devices) ? devices : []).filter(device => device.accountName === echoName);
  if (matches.length !== 1) throw new Error(presenceOutputText_("alexa.echoMatch"));
  const device = matches[0];
  const values = {
    ALEXA_CURRENT_DEVICE_TYPE: device.deviceType,
    ALEXA_CURRENT_DSN: device.serialNumber,
    ALEXA_CUSTOMER_ID: device.deviceOwnerCustomerId,
  };
  return JSON.parse(serialized.replace(pattern, key => {
    if (!values[key]) throw new Error(presenceOutputText_("alexa.echoMissing"));
    return JSON.stringify(values[key]).slice(1, -1);
  }));
}

function alexaRoutines_(session) {
  const response = alexaRequest_('https://alexa.amazon.co.jp/api/behaviors/v2/automations?limit=200', {
    headers: alexaHeaders_(session),
  }, presenceOutputText_("alexa.getRoutines"));
  const routines = alexaJson_(response, presenceOutputText_("alexa.getRoutines"));
  if (!Array.isArray(routines)) throw new Error(presenceOutputText_("alexa.unexpectedRoutines"));
  return routines;
}

function alexaSession_() {
  const response = alexaRequest_('https://api.amazon.co.jp/ap/exchangetoken/cookies', {
    method: 'post',
    headers: { 'x-amzn-identity-auth-domain': 'api.amazon.co.jp' },
    payload: {
      app_name: 'Amazon Alexa',
      requested_token_type: 'auth_cookies',
      domain: 'www.amazon.co.jp',
      source_token_type: 'refresh_token',
      source_token: alexaProperty_('ALEXA_REFRESH_TOKEN'),
    },
  }, presenceOutputText_("alexa.getSession"));
  const groups = alexaJson_(response, presenceOutputText_("alexa.getSession")).response?.tokens?.cookies;
  const session = Object.create(null);
  for (const [domain, cookies] of Object.entries(groups || {})) {
    if (!['amazon.co.jp', 'alexa.amazon.co.jp'].includes(domain.replace(/^\./, ''))) continue;
    for (const cookie of cookies) alexaSetCookie_(session, cookie.Name, cookie.Value);
  }
  if (!Object.keys(session).some(name => /^s?at-/.test(name))) {
    throw new Error(presenceOutputText_("alexa.missingCookies"));
  }
  for (const path of ['/api/language', '/templates/oobe/d-device-pick.handlebars', '/api/devices-v2/device?cached=false']) {
    if (session.csrf) break;
    const bootstrap = UrlFetchApp.fetch('https://alexa.amazon.co.jp' + path, {
      headers: alexaHeaders_(session),
      followRedirects: false,
      muteHttpExceptions: true,
    });
    const headers = bootstrap.getAllHeaders();
    const cookieHeader = Object.keys(headers).find(name => name.toLowerCase() === 'set-cookie');
    if (!cookieHeader) continue;
    for (const header of [].concat(headers[cookieHeader])) {
      for (const cookie of header.split(/,(?=\s*[^ ,;=]+\s*=)/)) {
        const pair = cookie.split(';', 1)[0].trim();
        const equals = pair.indexOf('=');
        if (equals > 0) alexaSetCookie_(session, pair.slice(0, equals), pair.slice(equals + 1));
      }
    }
  }
  if (!session.csrf) throw new Error(presenceOutputText_("alexa.missingCsrf"));
  return session;
}

function alexaSetCookie_(session, name, value) {
  if (typeof name !== 'string' || !/^[\w.-]+$/.test(name)) return;
  if (typeof value !== 'string' || /[;\r\n]/.test(value)) return;
  if (value) session[name] = value;
  else delete session[name];
}

function alexaHeaders_(session) {
  const headers = {
    Cookie: Object.entries(session).map(([name, value]) => name + '=' + value).join('; '),
    Origin: 'https://alexa.amazon.co.jp',
    Referer: 'https://alexa.amazon.co.jp/spa/index.html',
    Accept: 'application/json',
  };
  if (session.csrf) headers.csrf = session.csrf;
  return headers;
}

function alexaRequest_(url, options, operation) {
  let response;
  try {
    response = UrlFetchApp.fetch(url, Object.assign({
      followRedirects: false,
      muteHttpExceptions: true,
    }, options));
  } catch (_) {
    throw new Error(operation + presenceOutputText_("alexa.requestFailed"));
  }
  const status = response.getResponseCode();
  if (status < 200 || status >= 300) throw new Error(operation + presenceOutputText_("alexa.httpFailed") + status);
  return response;
}

function alexaJson_(response, operation) {
  try {
    return JSON.parse(response.getContentText());
  } catch (_) {
    throw new Error(operation + presenceOutputText_("alexa.invalidJson"));
  }
}

function alexaProperty_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value || !value.trim()) throw new Error(presenceOutputText_("alexa.propertyPrefix") + name + presenceOutputText_("alexa.propertyMissing"));
  return value.trim();
}
