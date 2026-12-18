'use strict';
// These helpers are embedded in ModelService. A review is bound to the exact
// provider, operation, entry and health marker. Never submit the key or label.
function cherryIssueIndex(providerId, entries, rows) {
  if (!Array.isArray(rows) || !Array.isArray(entries)) throw Error('服务商数据不可用');
  const flags = new Map(), ids = new Set();
  for (const row of rows) {
    if (row?.p !== providerId || typeof row.k !== 'string') continue;
    flags.set(row.k, flags.has(row.k) ? null : row);
  }
  for (const entry of entries) {
    if (ids.has(entry.id)) flags.set(entry.id,null);
    ids.add(entry.id);
  }
  return flags;
}
function cherryIssueCheck(providerId, action, entry, flag) {
  if (flag===null || (action!=='picked' && (!flag || !['balance', 'blocked', 'invalid', 'inactive', 'suspended', 'banned'].includes(flag.reason) ||
      !Number.isSafeInteger(flag.at) || flag.at <= 0 ||
      (flag.status != null && (!Number.isInteger(flag.status) || flag.status < 0 || flag.status > 599)) ||
      (flag.historical !== false && flag.historical !== undefined) || flag.reenabledAt != null || flag.recoveredAt != null)) ||
      typeof entry.isEnabled !== 'boolean' || (action === 'pause' && !entry.isEnabled) ||
      typeof entry.key !== 'string' || !entry.key || typeof entry.id !== 'string' || !entry.id) return null;
  const crypto = require('node:crypto');
  const secret = cherryIssueCheck.secret ??= crypto.randomBytes(32);
  const stamp = action==='picked'?JSON.stringify([flag??null,entry.isEnabled]):JSON.stringify([flag.at, flag.reason, flag.status, entry.isEnabled]);
  const proof = crypto.createHmac('sha256', secret).update(JSON.stringify([
    providerId, action, entry.id, entry.key, entry.label ?? null, entry.isEnabled, flag
  ])).digest('hex');
  return { stamp, proof };
}
function cherryReviewIssues(service, providerId, action) {
  if (!['delete', 'pause', 'picked'].includes(action)) throw Error('无效的批量操作');
  assertManagedCherryProviderMutationAllowed(providerId, 'review API key issues');
  const keys = service.getApiKeys(providerId);
  const rows = require_Application.application.get('PreferenceService').get('chat.retry.local_health_v2');
  const flags = cherryIssueIndex(providerId, keys, rows);
  return { keys, cherryChecks: keys.map(k => cherryIssueCheck(providerId, action, k, flags.get(k.id))) };
}
async function cherryManageIssues(service, providerId, payload) {
  assertManagedCherryProviderMutationAllowed(providerId, 'manage API key issues');
  const { action, items } = payload ?? {};
  if (!['delete', 'pause', 'picked'].includes(action) || !Array.isArray(items) || !items.length || items.length > 10000 ||
      Object.keys(payload).length !== 2) throw Error('无效的批量操作');
  const selected = new Map();
  for (const item of items) {
    if (!item || Object.keys(item).length !== 2 || !Object.hasOwn(item,'id') || !Object.hasOwn(item,'proof') ||
        typeof item.id !== 'string' || !item.id || item.id.length > 512 || selected.has(item.id) ||
        typeof item.proof !== 'string' || !/^[0-9a-f]{64}$/.test(item.proof)) throw Error('批量确认信息有误');
    selected.set(item.id, item.proof);
  }
  const app = require_Application.application, prefs = app.get('PreferenceService');
  const pref = 'chat.retry.local_health_v2', remove = action !== 'pause';
  const affected = new Map();
  // Read the current provider inside the transaction. No stale renderer list,
  // async gap, notification or credential invalidation before commit.
  app.get('DbService').getDb().transaction(tx => {
    const table = require_message.userProviderTable;
    const where = require_message.eq(table.providerId, providerId);
    const [row] = tx.select().from(table).where(where).limit(1).all();
    assertProviderAvailable(row, providerId);
    if (row.authConfig?.type && row.authConfig.type !== 'api-key') throw Error('当前服务商不支持批量密钥操作');
    const entries = row.apiKeys ?? [], flags = cherryIssueIndex(providerId, entries, prefs.get(pref));
    const next = [];
    for (const entry of entries) {
      const flag = flags.get(entry.id), proof = selected.get(entry.id);
      if (!proof || cherryIssueCheck(providerId, action, entry, flag)?.proof !== proof) {
        next.push(entry);
        continue;
      }
      affected.set(entry.id, flag);
      if (!remove) next.push({ ...entry, isEnabled: false });
    }
    if (!affected.size) return;
    const [updated] = tx.update(table).set({apiKeys: next}).where(where).returning({providerId:table.providerId}).all();
    if (updated?.providerId !== providerId) throw Error('密钥列表未保存');
  });
  // The key list and the preference cache are separate stores. Never report a
  // failed preference notification as a failed delete or replay the transaction.
  let cleanupFailed = false;
  if (affected.size) {
    try {
      service.cherryHealth.retireBatch(providerId, affected.keys(), remove);
      if (remove) {
        const latest = prefs.get(pref);
        const next = latest.filter(r => !(r?.p === providerId && affected.has(r.k) &&
          JSON.stringify(affected.get(r.k)) === JSON.stringify(r)));
        if (next.length !== latest.length) await prefs.set(pref, next);
      }
    } catch { cleanupFailed = true; }
  }
  return { done: affected.size, skipped: items.length - affected.size, cleanupFailed };
}
module.exports = { cherryIssueIndex, cherryIssueCheck, cherryReviewIssues, cherryManageIssues };
