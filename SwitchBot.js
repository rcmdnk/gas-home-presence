function switchBotRequest_(props, path, method) {
  const token = props.SWITCHBOT_TOKEN;
  const secret = props.SWITCHBOT_SECRET;
  if (!token || !secret) throw new Error(presenceOutputText_("switchbot.missingCredentials"));

  const t = String(Date.now());
  const nonce = Utilities.getUuid();
  const digest = Utilities.computeHmacSha256Signature(token + t + nonce, secret, Utilities.Charset.UTF_8);
  const sign = Utilities.base64Encode(digest);
  let response;
  try {
    response = UrlFetchApp.fetch('https://api.switch-bot.com/v1.1' + path, {
      method,
      contentType: 'application/json',
      headers: { Authorization: token, t, nonce, sign },
      followRedirects: false,
      muteHttpExceptions: true,
    });
  } catch (error) {
    throw new Error(presenceOutputText_("switchbot.connectionFailed"));
  }
  const httpStatus = response.getResponseCode();
  if (httpStatus < 200 || httpStatus >= 300) throw new Error(presenceOutputText_("switchbot.httpFailed") + httpStatus);
  const result = parsePresenceProperty_(response.getContentText());
  if (result?.statusCode !== 100) {
    const code = Number.isInteger(result?.statusCode) ? result.statusCode : 'unknown';
    throw new Error(presenceOutputText_("switchbot.statusFailed") + code);
  }
  return result.body;
}

function switchBotPresenceSceneId_(props, trigger) {
  const prefix = trigger === 'first_home' ? 'SWITCHBOT_FIRST_HOME' : 'SWITCHBOT_ALL_AWAY';
  const name = props[prefix + '_SCENE_NAME']?.trim();
  if (!name) {
    const sceneId = props[prefix + '_SCENE_ID'];
    if (sceneId) return sceneId;
    throw new Error(prefix + presenceOutputText_("switchbot.missingSceneName"));
  }
  const matches = switchBotManualScenes_(props).filter(scene => scene.sceneName === name);
  if (matches.length !== 1 || !matches[0].sceneId) {
    throw new Error(presenceOutputText_("switchbot.ambiguousScene"));
  }
  return matches[0].sceneId;
}

function checkSwitchBotPresenceScenes() {
  const props = PropertiesService.getScriptProperties().getProperties();
  for (const trigger of ['first_home', 'all_away']) {
    switchBotPresenceSceneId_(props, trigger);
    console.info(presenceOutputText_("switchbot.sceneFound"), trigger);
  }
}

function switchBotManualScenes_(props = PropertiesService.getScriptProperties().getProperties()) {
  const scenes = switchBotRequest_(props, '/scenes', 'get');
  if (!Array.isArray(scenes)) throw new Error(presenceOutputText_("switchbot.unavailableScenes"));
  return scenes.map(({ sceneId, sceneName }) => ({ sceneId, sceneName }));
}
