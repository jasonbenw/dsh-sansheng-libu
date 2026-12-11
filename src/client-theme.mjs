const SHARED_CSS = `
/* ============ 统一设计系统：三省六部 v2.0 ============ */
.ssl-root {
  --ssl-fg: var(--dsw-alias-label-primary, #1f2328);
  --ssl-fg2: var(--dsw-alias-label-secondary, #4b5563);
  --ssl-mut: var(--dsw-alias-label-tertiary, #6b7280);
  --ssl-cap: var(--dsw-alias-label-caption, #9ca3af);
  --ssl-line: var(--dsw-alias-border-l1, rgba(0,0,0,.08));
  --ssl-line2: var(--dsw-alias-border-l2, rgba(0,0,0,.14));
  --ssl-line3: var(--dsw-alias-border-l3, rgba(0,0,0,.2));
  --ssl-panel: var(--dsw-alias-bg-layer-1, #fff);
  --ssl-sunken: var(--dsw-alias-bg-layer-2, #f4f4f2);
  --ssl-raised: var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1, #fff));
  --ssl-hover: var(--dsw-alias-interactive-bg-hover, rgba(0,0,0,.04));
  --ssl-brand: var(--dsw-alias-brand-primary, #1f2328);
  --ssl-brand-fg: var(--dsw-alias-brand-primary-invert, #fff);
  --ssl-seal: var(--dsw-alias-state-business-primary, #b4362b);
  --ssl-ok: var(--dsw-alias-state-success-primary, #2f7d4f);
  --ssl-warn: var(--dsw-alias-state-warn-primary, #b7791f);
  --ssl-err: var(--dsw-alias-state-error-primary, #c0392b);
  --ssl-info: var(--dsw-alias-button-info-fill, #3d6f8e);
  --ssl-serif: "Noto Serif SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif;
  --ssl-mono: "Cascadia Mono", "JetBrains Mono", Consolas, ui-monospace, monospace;
  color: var(--ssl-fg);
  font-size: 13px;
  line-height: 1.55;
  box-sizing: border-box;
}
.ssl-root *, .ssl-root *::before, .ssl-root *::after { box-sizing: border-box; }
.ssl-root { padding: 22px 28px 96px; max-width: 1200px; min-width: 0; width: 100%; margin: 0 auto; }

/* 容器查询：响应插件实际宽度 */
.ssl-root { container-type: inline-size; }

/* 头部 */
.ssl-head { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-bottom: 16px; }
.ssl-seal {
  width: 42px; height: 42px; flex: 0 0 42px; border-radius: 9px; display: grid; place-items: center;
  background: var(--ssl-seal); color: #fff; font: 700 22px/1 var(--ssl-serif, serif);
  box-shadow: inset 0 0 0 2px color-mix(in srgb, #fff 22%, transparent), 0 2px 8px color-mix(in srgb, var(--ssl-seal) 30%, transparent);
}
.ssl-head-text { flex: 1; min-width: 220px; }
.ssl-h1 { margin: 0; font: 700 20px/1.3 var(--ssl-serif, serif); letter-spacing: .04em; color: var(--ssl-fg); }
.ssl-sub { margin: 2px 0 0; font-size: 11px; color: var(--ssl-mut); }

/* 标签栏 */
.ssl-tabs { display: flex; gap: 4px; margin: 18px 0 18px; padding: 0 2px; max-width: 100%; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.ssl-tabs::-webkit-scrollbar { display: none; }
.ssl-tab {
  position: relative; flex: none; display: inline-flex; align-items: center; gap: 6px;
  padding: 9px 15px; border: 1px solid transparent; border-bottom: 0;
  background: transparent; color: var(--qc-muted, var(--ssl-fg2));
  cursor: pointer; white-space: nowrap; border-radius: 8px 8px 0 0; font-size: 13px;
  position: relative; bottom: -1px; transition: color .15s, background .15s;
}
.ssl-tab:hover { color: var(--qc-text, var(--ssl-fg)); background: var(--qc-panel, var(--ssl-panel)); }
.ssl-tab[aria-selected="true"] {
  color: var(--qc-gold2, var(--ssl-seal));
  background: var(--qc-panel, var(--ssl-panel));
  border-color: var(--qc-line, var(--ssl-line));
  font-weight: 700;
}
.ssl-tab[aria-selected="true"]::after {
  content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
  border-radius: 1px; background: currentColor;
}
.ssl-count {
  min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px;
  display: inline-grid; place-items: center; font-size: 11px; font-weight: 600;
  background: color-mix(in srgb, var(--ssl-warn) 18%, transparent); color: var(--ssl-warn);
}

/* 卡片 */
.ssl-card { background: var(--ssl-panel, var(--dsw-alias-bg-layer-1, #fff)); border: 1px solid var(--ssl-line, var(--dsw-alias-border-l1, rgba(0,0,0,.08))); border-radius: 12px; padding: 16px 18px; transition: border-color .2s, box-shadow .2s; }
.ssl-card + .ssl-card { margin-top: 12px; }
.ssl-card-h { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
.ssl-card-t { margin: 0; font-size: 14px; font-weight: 600; color: var(--ssl-fg); }
.ssl-panel { background: var(--ssl-panel); border: 1px solid var(--ssl-line); border-radius: 12px; padding: 16px; }
.ssl-panel.full { grid-column: 1 / -1; }
.ssl-panel h2 { font-size: 15px; margin: 0 0 12px; color: var(--ssl-seal, var(--qc-gold2)); letter-spacing: .04em; }

/* 表单 */
.ssl-field { display: block; margin-top: 10px; }
.ssl-label { display: block; margin-bottom: 4px; font-size: 11.5px; font-weight: 500; color: var(--ssl-mut); }
.ssl-input {
  width: 100%; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--ssl-line2);
  background: var(--ssl-panel); color: var(--ssl-fg); font: inherit; font-size: 13px; outline: none;
  transition: border-color .15s, box-shadow .15s;
}
.ssl-input:hover { border-color: var(--ssl-line3); }
.ssl-input:focus { border-color: var(--ssl-brand); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ssl-brand) 14%, transparent); }
.ssl-input:disabled { opacity: .55; cursor: not-allowed; }
.ssl-input::placeholder { color: var(--ssl-cap); }
textarea.ssl-input { min-height: 96px; resize: vertical; line-height: 1.6; }

/* 按钮 */
.ssl-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 32px; padding: 0 14px;
  border-radius: 8px; border: 1px solid var(--ssl-line2); background: var(--ssl-panel); color: var(--ssl-fg);
  font: inherit; font-size: 13px; cursor: pointer; white-space: nowrap; transition: background .15s, border-color .15s, opacity .15s;
}
.ssl-btn:hover:not(:disabled) { background: var(--ssl-hover, color-mix(in srgb, var(--ssl-fg) 4%, transparent)); border-color: var(--ssl-line3); }
.ssl-btn:disabled { opacity: .45; cursor: not-allowed; }
.ssl-btn:focus-visible { outline: 2px solid var(--ssl-brand); outline-offset: 2px; }
.ssl-btn--primary { background: var(--ssl-brand); border-color: var(--ssl-brand); color: var(--ssl-brand-fg); font-weight: 600; }
.ssl-btn--primary:hover:not(:disabled) { background: var(--ssl-brand); filter: brightness(1.08); }
.ssl-btn--seal { background: var(--ssl-seal); border-color: var(--ssl-seal); color: #fff; font-weight: 600; }
.ssl-btn--seal:hover:not(:disabled) { background: var(--ssl-seal); filter: brightness(1.08); }
.ssl-btn--danger { color: var(--ssl-err); border-color: color-mix(in srgb, var(--ssl-err) 40%, transparent); }
.ssl-btn--danger:hover:not(:disabled) { background: color-mix(in srgb, var(--ssl-err) 8%, transparent); border-color: var(--ssl-err); }
.ssl-btn--ghost { border-color: transparent; background: transparent; color: var(--ssl-fg2); }
.ssl-btn--sm { height: 26px; padding: 0 10px; font-size: 12px; border-radius: 7px; }

/* 状态药丸 */
.ssl-pill {
  display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 11px;
  font-size: 11.5px; font-weight: 500; white-space: nowrap; color: var(--ssl-mut);
  background: color-mix(in srgb, var(--ssl-mut) 12%, transparent);
}
.ssl-pill--warn { color: var(--ssl-warn); background: color-mix(in srgb, var(--ssl-warn) 14%, transparent); }
.ssl-pill--ok { color: var(--ssl-ok); background: color-mix(in srgb, var(--ssl-ok) 14%, transparent); }
.ssl-pill--err { color: var(--ssl-err); background: color-mix(in srgb, var(--ssl-err) 13%, transparent); }
.ssl-pill--seal { color: var(--ssl-seal); background: color-mix(in srgb, var(--ssl-seal) 13%, transparent); }
.ssl-pill--info { color: var(--ssl-info); background: color-mix(in srgb, var(--ssl-info) 14%, transparent); }
.ssl-pill--plain { color: var(--ssl-fg2); background: transparent; border: 1px solid var(--ssl-line2); }
.ssl-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: 0 0 6px; }
.ssl-dot--pulse { animation: ssl-pulse 1.4s ease-in-out infinite; }
@keyframes ssl-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .3; transform: scale(.75); } }

/* 流程条 */
.ssl-flow { display: flex; align-items: flex-start; gap: 0; overflow-x: auto; padding: 2px 0; }
.ssl-flow-step { flex: 1; min-width: 76px; display: flex; flex-direction: column; align-items: center; gap: 6px; position: relative; }
.ssl-flow-step::before { content: ""; position: absolute; top: 11px; right: 50%; width: 100%; height: 2px; background: var(--ssl-line2); z-index: 0; }
.ssl-flow-step:first-child::before { display: none; }
.ssl-flow-step.is-done::before, .ssl-flow-step.is-active::before, .ssl-flow-step.is-halted::before { background: var(--ssl-ok); }
.ssl-flow-node { position: relative; z-index: 1; width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 700; background: var(--ssl-panel); border: 2px solid var(--ssl-line2); color: var(--ssl-mut); }
.ssl-flow-step.is-done .ssl-flow-node { background: var(--ssl-ok); border-color: var(--ssl-ok); color: #fff; }
.ssl-flow-step.is-active .ssl-flow-node { border-color: var(--ssl-warn); color: var(--ssl-warn); box-shadow: 0 0 0 4px color-mix(in srgb, var(--ssl-warn) 18%, transparent); animation: ssl-ring 1.6s ease-in-out infinite; }
.ssl-flow-step.is-halted .ssl-flow-node { background: var(--ssl-err); border-color: var(--ssl-err); color: #fff; }
.ssl-flow-label { font-size: 11.5px; color: var(--ssl-mut); white-space: nowrap; }
.ssl-flow-step.is-active .ssl-flow-label, .ssl-flow-step.is-done .ssl-flow-label { color: var(--ssl-fg); }
.ssl-flow-step.is-active .ssl-flow-label { font-weight: 600; }
.ssl-flow-step.is-halted .ssl-flow-label { color: var(--ssl-err); font-weight: 600; }
@keyframes ssl-ring { 0%, 100% { box-shadow: 0 0 0 3px color-mix(in srgb, var(--ssl-warn) 20%, transparent); } 50% { box-shadow: 0 0 0 7px color-mix(in srgb, var(--ssl-warn) 6%, transparent); } }

/* 状态药丸 */
.ssl-pill { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 11.5px; font-weight: 500; white-space: nowrap; color: var(--ssl-mut); background: color-mix(in srgb, var(--ssl-mut) 12%, transparent); }
.ssl-pill--warn { color: var(--ssl-warn); background: color-mix(in srgb, var(--ssl-warn) 14%, transparent); }
.ssl-pill--ok { color: var(--ssl-ok); background: color-mix(in srgb, var(--ssl-ok) 14%, transparent); }
.ssl-pill--err { color: var(--ssl-err); background: color-mix(in srgb, var(--ssl-err) 13%, transparent); }
.ssl-pill--seal { color: var(--ssl-seal); background: color-mix(in srgb, var(--ssl-seal) 13%, transparent); }
.ssl-pill--info { color: var(--ssl-info); background: color-mix(in srgb, var(--ssl-info) 14%, transparent); }
.ssl-pill--plain { color: var(--ssl-fg2); background: transparent; border: 1px solid var(--ssl-line2); }
.ssl-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: 0 0 6px; }
.ssl-dot--pulse { animation: ssl-pulse 1.4s ease-in-out infinite; }
@keyframes ssl-pulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .3; transform: scale(.75); } }

/* 进度条 */
.ssl-progress { height: 6px; border-radius: 3px; background: var(--ssl-line); overflow: hidden; }
.ssl-progress > div { height: 100%; border-radius: 3px; transition: width .3s; }

/* 空状态 */
.ssl-empty { padding: 22px 12px; text-align: center; color: var(--ssl-mut); font-size: 12.5px; }

/* 模态框 */
.ssl-modal { position: fixed; inset: 0; z-index: 1500; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(12,3,4,.76); backdrop-filter: blur(3px); }
.ssl-modal__content { width: 100%; max-width: 640px; max-height: calc(100vh - 48px); background: var(--ssl-panel); border: 1px solid var(--ssl-line); border-radius: 14px; overflow: hidden; display: flex; flex-direction: column; }
.ssl-modal__header { display: flex; align-items: center; justify-content: space-between; padding: 16px 20px; border-bottom: 1px solid var(--ssl-line); }
.ssl-modal__body { padding: 20px; overflow: auto; }
.ssl-modal__footer { display: flex; justify-content: flex-end; gap: 8px; padding: 16px 20px; border-top: 1px solid var(--ssl-line); }

/* 响应式 */
@container (max-width: 640px) {
  .ssl-cols { grid-template-columns: 1fr !important; }
  .ssl-grid { grid-template-columns: 1fr !important; }
  .ssl-cols { grid-template-columns: 1fr !important; }
}
`

export default SHARED_CSS
