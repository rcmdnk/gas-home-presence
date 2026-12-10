const DAILY_PRESENCE_TAB = 'Daily Presence';
const DAILY_PRESENCE_COLUMNS = ['Date', 'User', 'Hours Home'];
const DAILY_PRESENCE_HANDLER = 'refreshDailyPresenceReport';

// Keep this handler to retire the hourly trigger on installations that already have one.
function refreshDailyPresenceReport() {
  removeLegacyPresenceReportTriggers_();
  const props = PropertiesService.getScriptProperties().getProperties();
  if (!props[PRESENCE_HISTORY_PROPERTY]) return;
  const result = withPresenceLock_(() => {
    const spreadsheet = SpreadsheetApp.openById(props[PRESENCE_HISTORY_PROPERTY]);
    const chart = updateDailyPresenceReport_(spreadsheet, presenceRoster_(props), Date.now());
    updatePresenceGuideChartLink_(spreadsheet, chart, presenceOutputLanguage_(props[PRESENCE_OUTPUT_LANGUAGE]));
    return { ok: true };
  });
  if (!result.ok) throw new Error(result.error);
}

function removeLegacyPresenceReportTriggers_() {
  ScriptApp.getProjectTriggers()
    .filter(trigger => trigger.getHandlerFunction() === DAILY_PRESENCE_HANDLER)
    .forEach(trigger => ScriptApp.deleteTrigger(trigger));
}

function updateDailyPresenceReport_(spreadsheet, members, now) {
  const timeZone = spreadsheet.getSpreadsheetTimeZone();
  const labels = Object.fromEntries(['en', 'ja'].flatMap(language => [
    [presenceText_('presence.historyHome', language), true],
    [presenceText_('presence.historyAway', language), false],
  ]));
  const rows = [];
  for (const member of members.values()) {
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
  const chart = ensurePresenceChart_(spreadsheet);
  const selected = chart.getRange('B1');
  if (!selected.getValue() && rows.length) selected.setValue(/^[=+@-]/.test(rows[0][1]) ? "'" + rows[0][1] : rows[0][1]);
  SpreadsheetApp.flush();
  return chart;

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

function ensurePresenceChart_(spreadsheet) {
  const existing = spreadsheet.getSheetByName('Presence Chart') || spreadsheet.getSheetByName('在宅時間グラフ');
  if (existing) {
    const end = existing.getRange('B3');
    if (end.getFormula() === '=TODAY()-1') end.setFormula('=TODAY()');
    return existing;
  }

  const chart = spreadsheet.insertSheet('Presence Chart');
  chart.getRange('A1:A4').setValues([['User'], ['Start date'], ['End date'], ['Date']]);
  chart.getRange('B2:B4').setValues([['=TODAY()-29'], ['=TODAY()'], ['Hours at home']]);
  chart.getRange('B2:B3').setNumberFormat('yyyy-mm-dd');
  chart.getRange('A5:A').setNumberFormat('yyyy-mm-dd');
  chart.getRange('B5:B').setNumberFormat('0.00');
  chart.getRange('O1').setFormula("=IFNA(SORT(UNIQUE(FILTER('Daily Presence'!B2:B,'Daily Presence'!B2:B<>\"\"))),\"\")");
  chart.getRange('B1').setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInRange(chart.getRange('O1:O'), true).setAllowInvalid(false).build());
  chart.getRange('A5').setFormula("=IFNA(SORT(FILTER({'Daily Presence'!A2:A,'Daily Presence'!C2:C},'Daily Presence'!B2:B=B1,'Daily Presence'!A2:A>=B2,'Daily Presence'!A2:A<=B3),1,TRUE),\"\")");
  chart.setColumnWidths(1, 2, 150);
  chart.hideColumns(15);
  chart.setFrozenRows(4);
  chart.insertChart(chart.newChart().asColumnChart()
    .addRange(chart.getRange('A4:B')).setNumHeaders(1).setPosition(5, 4, 0, 0)
    .setOption('title', 'Daily time at home')
    .setOption('hAxis', { title: 'Date' })
    .setOption('vAxis', { title: 'Hours at home', viewWindow: { min: 0, max: 24 } })
    .setOption('legend', { position: 'none' }).build());
  return chart;
}

function updatePresenceGuideChartLink_(spreadsheet, chart, language) {
  let guide = spreadsheet.getSheetByName(presenceText_('presence.historyGuide', language)) ||
    spreadsheet.getSheetByName(presenceText_('presence.historyGuide', language === 'ja' ? 'en' : 'ja'));
  if (!guide) {
    guide = spreadsheet.insertSheet(presenceText_('presence.historyGuide', language));
    guide.appendRow([presenceText_('presence.historyGuideText', language)]);
  }
  const gid = '#gid=' + chart.getSheetId();
  const last = guide.getLastRow();
  const formulas = last ? guide.getRange(1, 2, last, 1).getFormulas() : [];
  for (const [index, [formula]] of formulas.entries()) {
    if (/^=HYPERLINK\("https:\/\/datastudio\.google\.com\//i.test(formula) &&
        guide.getRange(index + 1, 1).getValue() === '日別の在宅時間') {
      guide.getRange(index + 1, 1, 1, 2).clearContent();
    }
  }
  if (formulas.some(([formula]) => formula.includes(gid + '"'))) return;
  guide.appendRow(language === 'ja'
    ? ['在宅時間グラフ', '=HYPERLINK("' + gid + '","Sheets で見る")']
    : ['Daily time at home', '=HYPERLINK("' + gid + '","Open chart")']);
}
