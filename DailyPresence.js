const DAILY_PRESENCE_TAB = 'Daily Presence';
const DAILY_PRESENCE_COLUMNS = ['Date', 'User', 'Hours Home'];
const DAILY_PRESENCE_HANDLER = 'refreshDailyPresenceReport';

function installDailyPresenceReport() {
  const reportUrl = refreshDailyPresenceReport();
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === DAILY_PRESENCE_HANDLER)) {
    ScriptApp.newTrigger(DAILY_PRESENCE_HANDLER).timeBased().everyHours(1).create();
  }
  return reportUrl;
}

function refreshDailyPresenceReport() {
  const props = PropertiesService.getScriptProperties().getProperties();
  const spreadsheetId = props[PRESENCE_HISTORY_PROPERTY];
  if (!spreadsheetId) throw new Error('Set up presence history before creating the daily report.');
  const spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  const timeZone = spreadsheet.getSpreadsheetTimeZone();
  const now = Date.now();
  const labels = Object.fromEntries(['en', 'ja'].flatMap(language => [
    [presenceText_('presence.historyHome', language), true],
    [presenceText_('presence.historyAway', language), false],
  ]));
  const rows = [];
  for (const member of presenceRoster_(props).values()) {
    const source = spreadsheet.getSheetByName(member.personId);
    if (!source || source.getLastRow() < 2) continue;
    const events = source.getRange(2, 1, source.getLastRow() - 1, 2).getValues()
      .filter(([time, label]) => time instanceof Date && Object.hasOwn(labels, label))
      .map(([time, label]) => ({ at: time.getTime(), home: labels[label] }));
    for (const [day, milliseconds] of dailyPresenceTotals_(events, now, timeZone)) {
      rows.push([day, member.name, milliseconds / 3600000]);
    }
  }
  rows.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  const report = spreadsheet.getSheetByName(DAILY_PRESENCE_TAB) || spreadsheet.insertSheet(DAILY_PRESENCE_TAB);
  const previousLastRow = report.getLastRow();
  if (previousLastRow && report.getRange(1, 1, 1, DAILY_PRESENCE_COLUMNS.length).getValues()[0]
    .some((heading, index) => heading !== DAILY_PRESENCE_COLUMNS[index])) {
    throw new Error('A tab named Daily Presence already exists with different headers.');
  }

  const body = [DAILY_PRESENCE_COLUMNS, ...rows];
  if (body.length > report.getMaxRows()) {
    report.insertRowsAfter(report.getMaxRows(), body.length - report.getMaxRows());
  }
  report.getRange(1, 1, body.length, DAILY_PRESENCE_COLUMNS.length).setValues(
    body.map((row, index) => index && /^[=+-@]/.test(row[1]) ? [row[0], "'" + row[1], row[2]] : row)
  );
  if (previousLastRow > body.length) {
    report.getRange(body.length + 1, 1, previousLastRow - body.length, DAILY_PRESENCE_COLUMNS.length).clearContent();
  }
  report.setFrozenRows(1);
  if (rows.length) {
    report.getRange(2, 1, rows.length, 1).setNumberFormat('yyyy-mm-dd');
    report.getRange(2, 3, rows.length, 1).setNumberFormat('0.00');
  }
  SpreadsheetApp.flush();
  const url = spreadsheet.getUrl() + '#gid=' + report.getSheetId();
  console.info('Daily presence report: ' + url);
  return url;
}

function dailyPresenceTotals_(events, now, timeZone) {
  const history = events.filter(event => Number.isFinite(event.at) && event.at <= now)
    .sort((a, b) => a.at - b.at);
  if (!history.length) return [];

  const firstDay = Utilities.formatDate(new Date(history[0].at), timeZone, 'yyyy-MM-dd');
  const today = Utilities.formatDate(new Date(now), timeZone, 'yyyy-MM-dd');
  const first = Date.parse(firstDay + 'T00:00:00Z');
  const last = Date.parse(today + 'T00:00:00Z');
  const localMidnight = day => Utilities.parseDate(new Date(day).toISOString().slice(0, 10), timeZone, 'yyyy-MM-dd');
  let eventIndex = 0;
  let home = false;
  const totals = [];
  let dayStart = localMidnight(first);
  for (let day = first; day <= last; day += 86400000) {
    const nextStart = localMidnight(day + 86400000);
    const end = Math.min(now, nextStart.getTime());
    let cursor = dayStart.getTime();
    let homeMs = 0;
    while (eventIndex < history.length && history[eventIndex].at < end) {
      const event = history[eventIndex++];
      if (home) homeMs += Math.max(0, event.at - cursor);
      cursor = Math.max(cursor, event.at);
      home = event.home;
    }
    if (home) homeMs += end - cursor;
    totals.push([dayStart, homeMs]);
    dayStart = nextStart;
  }
  return totals;
}
