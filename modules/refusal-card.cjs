'use strict';
// Renderer-only. Unknown cases retain Cherry’s native presentation.
// A hint belongs to one terminal error. Do not consult session logs, earlier
// streams, an errors[] array, a cause, prompts, tool arguments, or retry flags.
function cherryAuthCard(error,category,language){
  if(!['auth','unknown'].includes(category)||!error||error.i18nKey||error.errorSource==='local'||error.claudeCodeExitCategory)return;
  const lang=typeof language==='string'?language.toLowerCase().split(/[-_]/)[0]:'';
  if(!['zh','en'].includes(lang))return;
  const e=error.name==='AI_RetryError'?error.lastError:error;
  if(!e||e.errorSource==='local'||e.finishReason||e.toolName||e.i18nKey||e.name==='AbortError')return;
  if([error.status,error.statusCode,e.status,e.statusCode].some(v=>v!=null&&Number(v)!==401))return;
  if([error.providerErrorCategory,e.providerErrorCategory].some(v=>v&&!['unknown','auth'].includes(v)))return;
  let direct=e;
  if(typeof e.message==='string'&&e.message.length<8192){
    const wrapper=/^cherry-gateway\/[a-zA-Z0-9_.-]{1,128} API error \(401\):\s*(\{[\s\S]*\})$/.exec(e.message);
    if(wrapper){try{direct={statusCode:401,data:JSON.parse(wrapper[1])}}catch{return}}
  }
  if(Number(direct.statusCode??direct.status)!==401)return;
  const evidence=cherryAuthEvidence(direct),zh=lang==='zh';
  if(!evidence)return;
  const title=({inactive:zh?'用户账户未激活或已停用':'User account inactive',banned:zh?'服务商已封禁用户账户':'Provider reported a banned user',suspended:zh?'服务商已暂停用户账户':'Provider reported a suspended user'})[evidence.kind];
  return {kind:'account',title:title+' (401)',detail:(evidence.code==='ACCOUNT_STATUS'?'':evidence.code+' · ')+(zh?'请在密钥管理中查看对应的状态和处理记录，或联系服务商确认。':'Check the corresponding entry in key management or contact your provider.')};
}
function cherryRefusalCard(error, category, language) {
  const locale = typeof language === 'string' ? language.toLowerCase().split(/[-_]/)[0] : '';
  if (!['zh', 'en'].includes(locale) || !['permission', 'server', 'content', 'unknown'].includes(category)) return;
  const zh = locale === 'zh';
  const plain = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const allowed = v => plain(v) && !v.i18nKey && !v.claudeCodeExitCategory && !v.toolName && !v.finishReason &&
    (!v.errorSource || v.errorSource === 'provider') &&
    [v.providerErrorCategory, v.providerErrorCodeCategory].every(c => !c || ['permission', 'server', 'content', 'unknown'].includes(c));
  if (!allowed(error)) return;
  const e = error.name === 'AI_RetryError' ? error.lastError : error;
  if (!allowed(e) || e.lastError != null || e.errors != null || e.originalError != null) return;
  if (e.name && !['Error', 'AI_APICallError', 'GatewayError', 'StreamError'].includes(e.name)) return;
  // Unnormalized or conflicting payloads stay with the native renderer.
  if ([error, e].some(v => v.data != null || v.responseBody != null || v.error != null || v.response != null)) return;
  if (typeof e.message !== 'string' || e.message.length > 8192) return;
  const statuses = [e.statusCode, e.status].filter(s => s != null);
  const codes = [error.code, error.providerErrorCode, e.code, e.providerErrorCode].filter(c => c != null);
  let text = e.message.trim();
  const envelope = /^cherry-gateway\/[a-zA-Z0-9_.-]{1,128} API error \((403|500)\):\s*(\{[\s\S]*\})$/.exec(text);
  if (envelope) {
    statuses.push(envelope[1]);
    let payload;
    try { payload = JSON.parse(envelope[2]); } catch { return; }
    if (!plain(payload) || !plain(payload.error)) return;
    const messages = [];
    const read = node => {
      if (!plain(node)) return false;
      if (node.statusCode != null) statuses.push(node.statusCode);
      if (node.status != null && node.status !== 'failed') statuses.push(node.status);
      if (node.code != null) codes.push(node.code);
      if (node.type != null && !['response.failed', 'server_error', 'permission_error', 'upstream_error'].includes(node.type)) return false;
      if (node.message != null) {
        if (typeof node.message !== 'string') return false;
        messages.push(node.message.trim());
      }
      return true;
    };
    for (const node of [payload, payload.error]) {
      if (!read(node)) return;
      if (node.response != null) {
        if (node.type !== 'response.failed' || !plain(node.response) || !plain(node.response.error) ||
            (node.response.status != null && node.response.status !== 'failed') || !read(node.response.error)) return;
      }
    }
    if (!messages.length || messages.some(m => m !== messages[0])) return;
    text = messages[0];
  }
  // A wrapper can contradict, but can never supply, the terminal status.
  if (!statuses.length) return;
  for (const n of [error.status, error.statusCode]) if (n != null) statuses.push(n);
  if (!statuses.every(n => n === 403 || n === '403' || n === 500 || n === '500')) return;
  const status = Number(statuses[0]);
  if (statuses.some(n => Number(n) !== status)) return;
  if (codes.some(c => !['upstream_error', 'internal_error', 'permission_denied', 'forbidden'].includes(c))) return;
  const cn = '该会话已被网络安全策略屏蔽，请开启新会话';
  const en = 'this session is blocked by cyber-security policy, please start a new session';
  const normalized = text.toLowerCase().replace(/[。.]$/, '');
  const categories = [category, error.providerErrorCategory, error.providerErrorCodeCategory, e.providerErrorCategory, e.providerErrorCodeCategory];
  if (status === 403 && !categories.includes('server') && [cn, en, cn + ' / ' + en].includes(normalized)) {
    return {
      kind: 'session',
      title: zh ? '服务商已按安全策略屏蔽此会话（403）' : 'Provider policy blocked this session (403)',
      detail: zh ? '服务商要求新建会话。此提示针对当前会话，不能据此判断密钥失效。' : 'The provider asks you to start a new session. This does not establish that the API key is invalid.'
    };
  }
  if (categories.includes('content')) return;
  if (!/^upstream access forbidden(?:, please contact administrator)?$/i.test(normalized)) return;
  return {
    kind: 'upstream',
    title: zh ? `上游拒绝了本次请求（${status}）` : `The upstream service denied this request (${status})`,
    detail: zh ? '返回信息未说明具体原因，不能判断是会话、账户还是密钥受限。请联系服务商核实。' : 'The response does not say whether the session, account, or key is restricted. Contact the provider to confirm.'
  };
}

// Update the 2.2.8 error card without adding hooks or changing
// the serialized error, the detail payload, or the native dismissal handler.
function changeRefusalCard(code, once) {
  const root = 'var MessageErrorInfo = ({ partId, error, message }) => {';
  const heading = 'const localizedErrorMessage = (0, import_react.useMemo)(() => {';
  const canDiagnose = 'const canDiagnose = dataCollectionEnabled && claudeCodeExitCategory === void 0';
  const changes = [
    [root, cherryRefusalCard.toString() + '\n' + require('./auth-evidence.cjs').cherryAuthEvidence.toString() + '\n' + cherryAuthCard.toString() + '\n' + root],
    [heading, heading.replace('localizedErrorMessage', 'cherryNativeHeading')],
    [canDiagnose, [
      'const cherryHint = !errorI18nKey && !isOutputTruncation && !claudeCodeExitCategory && !authentication && !localModelFailure && !cherryCloudQuotaRejection && !creditReservation',
      '  ? cherryAuthCard(error,classification.category,i18n.resolvedLanguage||i18n.language) ?? cherryRefusalCard(error, classification.category, i18n.resolvedLanguage || i18n.language) : undefined;',
      'const localizedErrorMessage = cherryHint?.title ?? cherryNativeHeading;',
      canDiagnose.replace('= dataCollectionEnabled', '= !cherryHint && dataCollectionEnabled')
    ].join('\n')],
    ['children: cherryCloudQuotaText ||', 'children: cherryHint?.detail || cherryCloudQuotaText ||'],
    ['const canNavigate = !useAppOwnedHeading && !!classification.navTarget', 'const canNavigate = cherryHint?.kind !== "session" && !useAppOwnedHeading && !!classification.navTarget']
  ];
  for (const [from, to] of changes) code = once(code, from, to);
  return code;
}
module.exports = { cherryRefusalCard, changeRefusalCard };
