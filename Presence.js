const PRESENCE_TOKEN_PREFIX = 'PRESENCE_TOKEN_';
const PRESENCE_USER_PREFIX = 'PRESENCE_USER_';
const PRESENCE_STATE_PREFIX = 'PRESENCE_STATE_';
const PRESENCE_INVITE_PREFIX = 'PRESENCE_INVITE_';
const PRESENCE_ADMIN_HASH = 'PRESENCE_ADMIN_PASSWORD_SHA256';
const PRESENCE_ROOT_KEY = 'PRESENCE_ADMIN_ROOT_KEY';
const PRESENCE_ID = /^[A-Za-z0-9_-]{1,64}$/;
const PRESENCE_HEX = /^[0-9a-f]{64}$/;
const PRESENCE_INVITE_MILLIS = 10 * 60 * 1000;
const PRESENCE_SHORTCUT_PROPERTY = 'PRESENCE_SHORTCUT_LINK';
const PRESENCE_HISTORY_PROPERTY = 'PRESENCE_HISTORY_SPREADSHEET_ID';

function doGet(e) {
  const isInvite = e && e.parameter && e.parameter.invite === '1';
  return localizedPresencePage_(isInvite ? 'Invite' : 'Admin', e?.parameter?.lang);
}

function presenceWebAdmin(body) {
  if (!body || !['admin.list', 'admin.create', 'admin.remove', 'admin.invite',
    'admin.shortcut', 'admin.language'].includes(body.action)) {
    return presenceError_('invalid_action');
  }
  return authenticatedPresenceAdmin_(PropertiesService.getScriptProperties(), body);
}

// These public methods intentionally expose only the same one-time enrollment
// and non-secret template settings used by the invitation page.
function presenceWebInviteSettings() {
  const store = PropertiesService.getScriptProperties();
  return {
    endpoint: ScriptApp.getService().getUrl(),
    shortcutURL: store.getProperty(PRESENCE_SHORTCUT_PROPERTY) || '',
    shortcutName: presenceText_("presence.shortcutName", "ja"),
  };
}

function presenceWebEnroll(body) {
  if (!body || typeof body !== 'object') {
    return presenceError_('invite_invalid');
  }
  return enrollPresenceUser_(PropertiesService.getScriptProperties(), body);
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (error) {
    return presenceResponse_({ ok: false, error: 'invalid_json' });
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return presenceResponse_({ ok: false, error: 'invalid_event' });
  }
  const store = PropertiesService.getScriptProperties();
  const shortcutState = e.parameter && e.parameter.shortcut;
  if (shortcutState !== undefined && shortcutState !== null) {
    return presenceResponse_(receivePresenceShortcut_(store, shortcutState, body.deviceKey));
  }
  if (body.action === undefined || body.action === 'presence') {
    return presenceResponse_(receivePresence_(store, body));
  }
  if (body.action === 'enroll') {
    return presenceResponse_(enrollPresenceUser_(store, body));
  }
  if (typeof body.action === 'string' && body.action.startsWith('admin.')) {
    return presenceResponse_(authenticatedPresenceAdmin_(store, body));
  }
  return presenceResponse_(presenceError_('invalid_action'));
}

function authenticatedPresenceAdmin_(store, body) {
  if (!authorizedPresenceAdmin_(store, body.adminPassword)) {
    return presenceError_('admin_unauthorized');
  }
  return withPresenceLock_(() => {
    if (!authorizedPresenceAdmin_(store, body.adminPassword)) {
      return presenceError_('admin_unauthorized');
    }
    return managePresenceUsers_(store, body);
  });
}

function receivePresenceShortcut_(store, state, deviceKey) {
  if (!['home', 'away'].includes(state) || typeof deviceKey !== 'string') {
    return presenceError_('invalid_event');
  }
  const key = deviceKey.trim();
  const separator = key.indexOf('.');
  if (separator < 1) {
    return presenceError_('invalid_event');
  }
  const personId = key.slice(0, separator);
  const token = key.slice(separator + 1);
  return receivePresence_(store, { personId, token, state, occurredAt: new Date().toISOString() });
}

function receivePresence_(store, body) {
  if (!validPresenceID_(body.personId) || typeof body.token !== 'string' ||
      body.token.length < 32 || !['home', 'away'].includes(body.state) ||
      typeof body.occurredAt !== 'string' ||
      !/(Z|[+-][0-9]{2}:[0-9]{2})$/.test(body.occurredAt)) {
    return presenceError_('invalid_event');
  }
  const at = Date.parse(body.occurredAt);
  if (!Number.isFinite(at) || at > Date.now() + 5 * 60 * 1000) {
    return presenceError_('invalid_timestamp');
  }
  if (!matchesPresenceMember_(presenceMember_(store, body.personId), body.token)) {
    return presenceError_('unauthorized');
  }
  return withPresenceLock_(() => {
    const props = store.getProperties();
    const members = presenceRoster_(props);
    if (!matchesPresenceMember_(members.get(body.personId), body.token)) {
      return presenceError_('unauthorized');
    }
    const states = new Map([...members.keys()].map(id => [
      id, parsePresenceProperty_(props[PRESENCE_STATE_PREFIX + id]),
    ]));
    const previous = states.get(body.personId);
    const result = applyPresenceEvent_(states, body.personId, { state: body.state, at });
    if (result.updated) {
      store.setProperty(PRESENCE_STATE_PREFIX + body.personId, JSON.stringify(states.get(body.personId)));
    }
    const language = presenceOutputLanguage_(props[PRESENCE_OUTPUT_LANGUAGE]);
    if (result.trigger) {
      console.info(presenceText_('presence.trigger', language), result.trigger);
    }
    const spreadsheetId = props[PRESENCE_HISTORY_PROPERTY];
    if (spreadsheetId && result.updated && previous?.state !== body.state) {
      try {
        const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
        const sheet = presenceHistorySheet_(spreadsheet, members.get(body.personId), language);
        sheet.appendRow([new Date(at), body.state === 'home' ? presenceText_("presence.historyHome", language) : presenceText_("presence.historyAway", language)]);
        SpreadsheetApp.flush();
        result.historyLogged = true;
      } catch (error) {
        console.warn(presenceText_("presence.historyFailure", language), error.message);
        result.historyLogged = false;
      }
    }
    if (result.trigger) {
      try {
        const alexa = alexaRunPresenceRoutine_(result.trigger);
        result.alexaRoutineAccepted = alexa.requestAccepted === true;
      } catch (error) {
        console.warn(presenceText_("presence.alexaFailure", language), error.message);
        result.alexaRoutineAccepted = false;
      }
      if (props.SWITCHBOT_ENABLED === 'true') {
        try {
          const sceneId = switchBotPresenceSceneId_(props, result.trigger);
          switchBotRequest_(props, '/scenes/' + encodeURIComponent(sceneId) + '/execute', 'post');
          result.switchBotSceneAccepted = true;
        } catch (error) {
          console.warn(presenceText_("presence.switchBotFailure", language), error.message);
          result.switchBotSceneAccepted = false;
        }
      }
    }
    return { ok: true, ...result };
  });
}

// Run from the Apps Script editor as the project owner.
function setupPresenceHistory_() {
  const result = withPresenceLock_(() => {
    const store = PropertiesService.getScriptProperties();
    const props = store.getProperties();
    const language = presenceOutputLanguage_(props[PRESENCE_OUTPUT_LANGUAGE]);
    let spreadsheet;
    if (props[PRESENCE_HISTORY_PROPERTY]) {
      spreadsheet = SpreadsheetApp.openById(props[PRESENCE_HISTORY_PROPERTY]);
    } else {
      spreadsheet = SpreadsheetApp.create(presenceText_("presence.historyTitle", language));
      store.setProperty(PRESENCE_HISTORY_PROPERTY, spreadsheet.getId());
      spreadsheet.getSheets()[0].setName(presenceText_("presence.historyGuide", language)).appendRow([presenceText_("presence.historyGuideText", language)]);
    }
    spreadsheet.setSpreadsheetTimeZone('Asia/Tokyo');
    for (const member of presenceRoster_(props).values()) {
      presenceHistorySheet_(spreadsheet, member, language);
    }
    SpreadsheetApp.flush();
    return { ok: true, url: spreadsheet.getUrl() };
  });
  if (!result.ok) throw new Error(result.error);
  console.info(presenceOutputText_("presence.historyUrl"), result.url);
  return result.url;
}

function presenceHistorySheet_(spreadsheet, member, language) {
  const sheet = spreadsheet.getSheetByName(member.personId) || spreadsheet.insertSheet(member.personId);
  if (sheet.getLastRow() === 0) {
    sheet.getRange('A1:B1').setValues([[presenceText_("presence.historyTime", language), presenceText_("presence.historyType", language)]]).setFontWeight('bold');
    sheet.getRange('A1').setNote(member.name);
    sheet.getRange('A2:A').setNumberFormat('yyyy/mm/dd hh:mm:ss');
    sheet.setColumnWidth(1, 170);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function managePresenceUsers_(store, body) {
  const root = store.getProperty(PRESENCE_ROOT_KEY);
  if (!root || !PRESENCE_HEX.test(root)) {
    return presenceError_('admin_not_configured');
  }
  const props = store.getProperties();
  const members = presenceRoster_(props);
  if (body.action === 'admin.list') {
    return { ok: true, outputLanguage: presenceOutputLanguage_(props[PRESENCE_OUTPUT_LANGUAGE]), shortcutURL: props[PRESENCE_SHORTCUT_PROPERTY] || '',
      shortcutName: presenceText_("presence.shortcutName", "ja"),
      users: [...members.values()].map(member => ({
      personId: member.personId,
      name: member.name,
      hasState: Boolean(parsePresenceProperty_(props[PRESENCE_STATE_PREFIX + member.personId])),
    })).sort((a, b) => a.name.localeCompare(b.name)) };
  }
  if (body.action === 'admin.language') {
    if (!['en', 'ja'].includes(body.language)) return presenceError_('invalid_language');
    store.setProperty(PRESENCE_OUTPUT_LANGUAGE, body.language);
    return { ok: true, outputLanguage: body.language };
  }
  if (body.action === 'admin.shortcut') {
    const link = typeof body.shortcutURL === 'string' ? body.shortcutURL.trim() : '';
    if (link && !/^https:\/\/www\.icloud\.com\/shortcuts\/[0-9a-f]{32}$/i.test(link)) {
      return presenceError_('invalid_shortcut_link');
    }
    if (link) {
      store.setProperty(PRESENCE_SHORTCUT_PROPERTY, link);
    } else {
      store.deleteProperty(PRESENCE_SHORTCUT_PROPERTY);
    }
    return { ok: true, shortcutURL: link };
  }
  if (body.action === 'admin.create') {
    return createPresenceUser_(store, members, body.name, root);
  }
  const personId = body.personId;
  if (!validPresenceID_(personId)) {
    return presenceError_('invalid_person_id');
  }
  const member = members.get(personId);
  if (!member) {
    return presenceError_('user_not_found');
  }
  switch (body.action) {
    case 'admin.remove':
      store.deleteProperty(PRESENCE_INVITE_PREFIX + personId);
      store.deleteProperty(PRESENCE_STATE_PREFIX + personId);
      store.deleteProperty(PRESENCE_TOKEN_PREFIX + personId);
      store.deleteProperty(PRESENCE_USER_PREFIX + personId);
      return { ok: true };
    case 'admin.invite': {
      const ticket = presenceHmac_(root, 'invite:' + personId + ':' + Utilities.getUuid());
      const expiresAt = Date.now() + PRESENCE_INVITE_MILLIS;
      store.setProperty(PRESENCE_INVITE_PREFIX + personId, JSON.stringify({
        hash: presenceDigest_(ticket), expiresAt,
      }));
      return { ok: true, ticket, expiresAt, endpoint: ScriptApp.getService().getUrl() };
    }
    case 'admin.self':
      return presenceEnrollment_(member, root);
    default:
      return presenceError_('invalid_action');
  }
}

function createPresenceUser_(store, members, value, root) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || name.length > 64 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(name)) {
    return presenceError_('invalid_name');
  }
  const normalizedName = name.normalize('NFKC').toLowerCase();
  if ([...members.values()].some(member => member.name.normalize('NFKC').toLowerCase() === normalizedName)) {
    return presenceError_('user_exists');
  }
  const nonce = Utilities.getUuid();
  const personId = validPresenceID_(name) ? name : 'u_' + presenceHmac_(root, 'id:' + nonce).slice(0, 24);
  if (members.has(personId)) {
    return presenceError_('user_exists');
  }
  const token = presenceMemberToken_(root, personId, nonce);
  store.deleteProperty(PRESENCE_STATE_PREFIX + personId);
  store.deleteProperty(PRESENCE_INVITE_PREFIX + personId);
  store.setProperty(PRESENCE_USER_PREFIX + personId, JSON.stringify({
    name, nonce, tokenHash: presenceDigest_(token),
  }));
  return { ok: true, personId };
}

function enrollPresenceUser_(store, body) {
  if (!validPresenceID_(body.personId) || typeof body.ticket !== 'string' || !PRESENCE_HEX.test(body.ticket)) {
    return presenceError_('invite_invalid');
  }
  const key = PRESENCE_INVITE_PREFIX + body.personId;
  if (!matchesPresenceInvite_(store.getProperty(key), body.ticket)) {
    return presenceError_('invite_invalid');
  }
  return withPresenceLock_(() => {
    const member = presenceMember_(store, body.personId);
    if (!member || !matchesPresenceInvite_(store.getProperty(key), body.ticket)) {
      return presenceError_('invite_invalid');
    }
    const result = presenceEnrollment_(member, store.getProperty(PRESENCE_ROOT_KEY));
    if (result.ok) {
      store.deleteProperty(key);
    }
    return result;
  });
}

function matchesPresenceInvite_(saved, ticket) {
  const invite = parsePresenceProperty_(saved);
  return Boolean(invite && invite.expiresAt > Date.now() &&
    presenceEqual_(invite.hash, presenceDigest_(ticket)));
}

function presenceEnrollment_(member, root) {
  if (!root || !PRESENCE_HEX.test(root)) {
    return presenceError_('admin_not_configured');
  }
  const token = member.tokenHash
    ? presenceMemberToken_(root, member.personId, member.nonce)
    : member.legacyToken;
  if (!matchesPresenceMember_(member, token)) {
    return presenceError_('credential_unavailable');
  }
  return { ok: true, enrollment: { personId: member.personId, name: member.name, token } };
}

function presenceRoster_(props) {
  const ids = new Set();
  for (const key of Object.keys(props)) {
    for (const prefix of [PRESENCE_TOKEN_PREFIX, PRESENCE_USER_PREFIX]) {
      if (key.startsWith(prefix)) {
        const id = key.slice(prefix.length);
        if (validPresenceID_(id)) {
          ids.add(id);
        }
      }
    }
  }
  return new Map([...ids].flatMap(id => {
    const member = presenceMemberFromValues_(id, props[PRESENCE_USER_PREFIX + id], props[PRESENCE_TOKEN_PREFIX + id]);
    return member ? [[id, member]] : [];
  }));
}

function presenceMember_(store, id) {
  return presenceMemberFromValues_(id, store.getProperty(PRESENCE_USER_PREFIX + id),
    store.getProperty(PRESENCE_TOKEN_PREFIX + id));
}

function presenceMemberFromValues_(personId, record, legacyToken) {
  if (record !== undefined && record !== null) {
    const value = parsePresenceProperty_(record);
    if (value && typeof value.name === 'string' && typeof value.nonce === 'string' &&
        typeof value.tokenHash === 'string' && PRESENCE_HEX.test(value.tokenHash)) {
      return { personId, name: value.name, nonce: value.nonce, tokenHash: value.tokenHash };
    }
    return null;
  }
  return typeof legacyToken === 'string' && legacyToken.length >= 32
    ? { personId, name: personId, legacyToken }
    : null;
}

function matchesPresenceMember_(member, token) {
  if (!member || typeof token !== 'string') {
    return false;
  }
  return member.tokenHash
    ? presenceEqual_(member.tokenHash, presenceDigest_(token))
    : presenceEqual_(member.legacyToken, token);
}

function presenceMemberToken_(root, personId, nonce) {
  return presenceHmac_(root, 'member:' + personId + ':' + nonce);
}

function validPresenceID_(id) {
  return typeof id === 'string' && PRESENCE_ID.test(id);
}

function authorizedPresenceAdmin_(store, password) {
  return typeof password === 'string' && PRESENCE_HEX.test(password) &&
    presenceEqual_(store.getProperty(PRESENCE_ADMIN_HASH), presenceDigest_(password));
}

function presenceDigest_(value) {
  return presenceHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value, Utilities.Charset.UTF_8));
}

function presenceHmac_(root, value) {
  return presenceHex_(Utilities.computeHmacSha256Signature(value, root, Utilities.Charset.UTF_8));
}

function presenceHex_(bytes) {
  return bytes.map(byte => (byte & 255).toString(16).padStart(2, '0')).join('');
}

function presenceEqual_(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string' || left.length !== right.length) {
    return false;
  }
  let mismatch = 0;
  for (let index = 0; index < left.length; index++) {
    mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return mismatch === 0;
}

function parsePresenceProperty_(value) {
  try {
    return value ? JSON.parse(value) : null;
  } catch (error) {
    return null;
  }
}

function withPresenceLock_(operation) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) {
    return presenceError_('busy');
  }
  try {
    return operation();
  } finally {
    lock.releaseLock();
  }
}

function applyPresenceEvent_(states, personId, event) {
  const before = householdPresence_(states);
  const previous = states.get(personId);
  if (previous && event.at <= previous.at) {
    return { updated: false, household: before, trigger: null };
  }
  states.set(personId, event);
  const household = householdPresence_(states);
  let trigger = null;
  if (before === 'occupied' && household === 'empty') {
    trigger = 'all_away';
  } else if (before === 'empty' && household === 'occupied') {
    trigger = 'first_home';
  }
  return { updated: true, household, trigger };
}

function householdPresence_(states) {
  const people = [...states.values()];
  if (people.some(person => person && person.state === 'home')) {
    return 'occupied';
  }
  if (people.length && people.every(person => person && person.state === 'away')) {
    return 'empty';
  }
  return 'unknown';
}

function presenceError_(error) {
  return { ok: false, error };
}

function presenceResponse_(result) {
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

function testPresenceTransitions() {
  const scenarios = [
    {
      participants: ['a'],
      events: [
        ['a', 'home', 1, 'occupied', null, true],
        ['a', 'away', 2, 'empty', 'all_away', true],
        ['a', 'away', 2, 'empty', null, false],
        ['a', 'home', 1, 'empty', null, false],
        ['a', 'home', 3, 'occupied', 'first_home', true],
      ],
    },
    {
      participants: ['a', 'b', 'c'],
      events: [
        ['a', 'away', 1, 'unknown', null, true],
        ['b', 'away', 2, 'unknown', null, true],
        ['c', 'away', 3, 'empty', null, true],
        ['a', 'home', 4, 'occupied', 'first_home', true],
        ['b', 'home', 5, 'occupied', null, true],
        ['a', 'away', 6, 'occupied', null, true],
        ['b', 'away', 7, 'empty', 'all_away', true],
        ['c', 'home', 8, 'occupied', 'first_home', true],
      ],
    },
  ];
  for (const scenario of scenarios) {
    const states = new Map(scenario.participants.map(id => [id, null]));
    for (const [id, state, at, household, trigger, updated] of scenario.events) {
      const result = applyPresenceEvent_(states, id, { state, at });
      if (result.household !== household || result.trigger !== trigger || result.updated !== updated) {
        throw new Error('Unexpected result at event ' + at + ': ' + JSON.stringify(result));
      }
    }
  }
  console.info('Presence tests passed (13 events).');
}

function testPresenceOutputLanguage() {
  const password = 'a'.repeat(64);
  const props = { [PRESENCE_ROOT_KEY]: 'b'.repeat(64), [PRESENCE_ADMIN_HASH]: presenceDigest_(password) };
  const store = {
    getProperty: key => props[key],
    getProperties: () => ({ ...props }),
    setProperty: (key, value) => { props[key] = value; },
  };
  const admin = (action, language, adminPassword = password) =>
    authenticatedPresenceAdmin_(store, { action, language, adminPassword });
  if (admin('admin.list').outputLanguage !== 'ja' ||
      admin('admin.language', 'en', 'invalid').error !== 'admin_unauthorized' ||
      admin('admin.language', 'fr').error !== 'invalid_language' ||
      props[PRESENCE_OUTPUT_LANGUAGE] !== undefined ||
      admin('admin.language', 'en').outputLanguage !== 'en' ||
      admin('admin.list').outputLanguage !== 'en' ||
      admin('admin.language', 'ja').outputLanguage !== 'ja' ||
      props[PRESENCE_OUTPUT_LANGUAGE] !== 'ja' ||
      presenceText_('presence.historyHome', 'en') === presenceText_('presence.historyHome', 'ja')) {
    throw new Error('Presence output language test failed');
  }
  console.info('Presence output language tests passed.');
}
