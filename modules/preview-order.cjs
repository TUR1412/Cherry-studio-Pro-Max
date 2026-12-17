'use strict';

// Both renderers have two input paths. A retry put changes the value of an
// existing slot, not its position. Keep that slot out of process/history and
// render its current value after the message, never by reindexing source parts.
function changePreviewOrder(code,once){
  // Addressed live rows: use the existing side range, after parent/row filtering.
  // The native fold keeps the key and invalidates just the changed leaf on put.
  const source='const source = isCitationSourcePart(part);';
  code=once(code,source,'if (part.type === "data-retry") return { layout: { side: single(partId, entry) } };\n\t\t'+source);

  // Live side entries and plain snapshots now share the same display projection.
  // Preserve entry objects (including original indices and auxiliary keys). The
  // SDK uses one id, "retry"; a later settled value must also supersede a draft.
  const plain=`if (message.role !== "user" || visibleComposerFileTokens.length === 0) return {
		entries: entries.filter((entry) => !isHoistedEntry(entry)),
		hiddenImageTokens: EMPTY_HIDDEN_COMPOSER_TOKENS,
		associatedReadOnlyFilePreviews: EMPTY_ASSOCIATED_READ_ONLY_FILE_PREVIEWS
	};`;
  code=once(code,plain,`if (message.role !== "user" || visibleComposerFileTokens.length === 0) {
		let retries;
		const body = entries.filter((entry) => {
			if (message.role !== "assistant" || entry.part.type !== "data-retry") return !isHoistedEntry(entry);
			(retries ??= new Map()).set(entry.part.id ?? entry.partId ?? entry.index, entry);
			return false;
		});
		const tail = retries && [...retries.values()].filter(({ part }) => part.data?.state === "preview" || part.data?.state === "retrying");
		return {
			entries: body,
			cherryRetryTail: tail?.length ? tail : void 0,
			hiddenImageTokens: EMPTY_HIDDEN_COMPOSER_TOKENS,
			associatedReadOnlyFilePreviews: EMPTY_ASSOCIATED_READ_ONLY_FILE_PREVIEWS
		};
	}`);

  // A retry can be the only visible content. Do not cover it with a pending
  // placeholder, or insert a second loading indicator after existing text.
  code=once(code,'const empty = !liveLayout?.visible && !hasVisibleNonArtifactEntry',
    'const empty = !displayProjection.cherryRetryTail && !liveLayout?.visible && !hasVisibleNonArtifactEntry');
  code=once(code,'const showTrailingPlaceholder = isStreamLive && !message.isBeforeLatestRunInput',
    'const showTrailingPlaceholder = !displayProjection.cherryRetryTail && isStreamLive && !message.isBeforeLatestRunInput');

  // Keep AnimatePresence mounted in the same position. Its exit queue must not
  // retain a withdrawn draft when the real text arrives. Reuse native rendering
  // (partId, ErrorBoundary, RetryStatusBlock and streaming ChatMarkdown).
  const children='placeholder: emptyPlaceholder,\n\t\tchildren: content';
  return once(code,children,`placeholder: emptyPlaceholder,
		children: (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
			content,
			displayProjection.cherryRetryTail?.map((entry) => renderGroupedEntry(entry, message, false, renderOptions))
		] })`);
}
module.exports={changePreviewOrder};
