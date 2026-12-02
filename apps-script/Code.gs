/**
 * Money Track — Gmail → app sync (Google Apps Script).
 *
 * A Gmail filter puts the label "expenses/pending" on every Bancolombia alert.
 * Every hour syncExpenses() sends each labelled message to the app's
 * /api/ingest endpoint and moves the thread to "expenses/done" and out of the
 * inbox (or to "expenses/error", left in the inbox, if the app rejected it). The app ignores messages it has
 * already stored, so re-sending is always safe.
 *
 * Setup (details in README.md):
 *   1. Project Settings → Script Properties:
 *        INGEST_URL     https://<your-app>.vercel.app/api/ingest
 *        INGEST_SECRET  the same value as INGEST_SECRET in Vercel
 *   2. Run install() once from the editor and grant the permissions.
 *   3. Create the Gmail filter (label: expenses/pending).
 */

var LABEL_PENDING = 'expenses/pending';
var LABEL_DONE = 'expenses/done';
var LABEL_ERROR = 'expenses/error';
var MAX_THREADS_PER_RUN = 50;
var TIME_BUDGET_MS = 4.5 * 60 * 1000; // Apps Script stops runs at 6 minutes
// Gmail groups same-subject alerts into one thread. After a complete run, only
// messages newer than that run (minus this margin) are sent again.
var RESEND_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
var MAX_BODY_CHARS = 190000;
// Archive threads once Money Track has them (they stay under the expenses/done label).
// Set to false to keep them in the inbox.
var ARCHIVE_WHEN_DONE = true;

function syncExpenses() {
  var started = Date.now();
  var props = PropertiesService.getScriptProperties();
  var url = props.getProperty('INGEST_URL');
  var secret = props.getProperty('INGEST_SECRET');
  if (!url || !secret) {
    throw new Error('Set INGEST_URL and INGEST_SECRET in Project Settings → Script Properties.');
  }

  var pending = getLabel_(LABEL_PENDING);
  var done = getLabel_(LABEL_DONE);
  var failed = getLabel_(LABEL_ERROR);
  var lastFullSync = Number(props.getProperty('LAST_FULL_SYNC') || 0);
  var cutoff = lastFullSync ? lastFullSync - RESEND_WINDOW_MS : 0;

  var threads = pending.getThreads(0, MAX_THREADS_PER_RUN);
  var complete = threads.length < MAX_THREADS_PER_RUN;
  var stats = { sent: 0, rejected: 0, retry: 0 };

  for (var i = 0; i < threads.length; i++) {
    if (Date.now() - started > TIME_BUDGET_MS) {
      complete = false;
      break;
    }
    var thread = threads[i];
    var messages = thread.getMessages();
    var retryLater = false;
    var rejected = false;

    for (var j = 0; j < messages.length; j++) {
      var msg = messages[j];
      if (msg.getDate().getTime() < cutoff) continue; // sent in an earlier run

      var res = send_(url, secret, msg);
      var code = res.getResponseCode();
      if (code >= 200 && code < 300) {
        stats.sent++;
      } else if (code === 401 || code === 403) {
        // Wrong secret: stop and leave everything pending until it is fixed.
        throw new Error('Money Track rejected INGEST_SECRET (HTTP ' + code + '). Check Script Properties.');
      } else if (code >= 400 && code < 500) {
        rejected = true; // permanent: wrong sender, malformed message...
        stats.rejected++;
        console.warn('Rejected message ' + msg.getId() + ': HTTP ' + code + ' ' + res.getContentText().slice(0, 200));
      } else {
        retryLater = true; // server/network problem: try again next run
        stats.retry++;
        console.warn('Server error for message ' + msg.getId() + ': HTTP ' + code);
      }
    }

    if (retryLater) {
      complete = false;
      continue;
    }
    thread.removeLabel(pending);
    thread.addLabel(rejected ? failed : done);
    if (!rejected && ARCHIVE_WHEN_DONE) thread.moveToArchive();
  }

  if (complete) props.setProperty('LAST_FULL_SYNC', String(started));
  console.log('Money Track sync: ' + JSON.stringify(stats) + ', threads=' + threads.length + ', complete=' + complete);
}

/** Daily ping so the free Supabase project never pauses for inactivity. */
function keepAlive() {
  var props = PropertiesService.getScriptProperties();
  var url = (props.getProperty('INGEST_URL') || '').replace(/\/api\/ingest\/?$/, '/api/health');
  var res = UrlFetchApp.fetch(url, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + props.getProperty('INGEST_SECRET') },
    muteHttpExceptions: true,
    followRedirects: false,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Money Track health check failed: HTTP ' + res.getResponseCode());
  }
}

/** Run once: creates the labels and the time triggers (every hour + daily). Safe to run again. */
function install() {
  getLabel_(LABEL_PENDING);
  getLabel_(LABEL_DONE);
  getLabel_(LABEL_ERROR);
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    var fn = triggers[i].getHandlerFunction();
    if (fn === 'syncExpenses' || fn === 'keepAlive') ScriptApp.deleteTrigger(triggers[i]);
  }
  ScriptApp.newTrigger('syncExpenses').timeBased().everyHours(1).create();
  ScriptApp.newTrigger('keepAlive').timeBased().everyDays(1).atHour(7).create();
  console.log('Installed: labels created, syncExpenses every hour, keepAlive daily.');
}

/**
 * Use after labelling old emails by hand: forgets the last-sync marker so
 * every message under expenses/pending is sent (duplicates are ignored).
 */
function backfill() {
  PropertiesService.getScriptProperties().deleteProperty('LAST_FULL_SYNC');
  syncExpenses();
}

function send_(url, secret, msg) {
  var body = msg.getPlainBody() || msg.getBody() || '';
  var payload = {
    messageId: msg.getId(),
    from: msg.getFrom(),
    subject: msg.getSubject(),
    date: msg.getDate().toISOString(),
    body: body.slice(0, MAX_BODY_CHARS),
  };
  return UrlFetchApp.fetch(url, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + secret },
    payload: JSON.stringify(payload),
    muteHttpExceptions: true,
    followRedirects: false,
  });
}

function getLabel_(name) {
  return GmailApp.getUserLabelByName(name) || GmailApp.createLabel(name);
}
