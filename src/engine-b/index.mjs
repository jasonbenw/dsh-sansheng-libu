/**
 * Engine B 入口 - 编码编排引擎统一导出
 *
 * 命名归属（避免重复导出）：
 *   OFFICES / holderOf      → regime.mjs
 *   pressureOf              → prompts.mjs
 *   CATALOG / catalog*      → catalog.mjs
 *   TOOLS / locateTool      → setup.mjs
 *   PLUGIN_DIR 等 CLI 常量  → adapters.mjs
 */
export { runEdict, normalizeSteps, normalizeVerdict, deliverablePath } from './court.mjs'
export { I18nRegime, getI18nRegime, createI18nRegime, REGIME_STYLES, REGIME_IDS } from '../i18n-regime.mjs'
export { UnifiedStore } from '../unified-store.mjs'
export { SAMPLES, samplesByCategory, sampleById } from './samples.mjs'
export { runCourt, holderFor } from './court-runner.mjs'
export { dshAgent, runDshAgent, pickHostModel, pickFromModels, listHostModels, runAgentWithHost } from './host-agent.mjs'
export { GitOps } from '../gitops.mjs'
export {
  createChancellor, runChancellor, splitRequests, priorityOf, triage,
  orderQueue, pickNext, digest, MAX_BATCH,
} from './chancellor.mjs'
export {
  catalogEntry, catalogOfAgent, catalogSignedIn, catalogInstallPlan,
  installText, agentFromEntry, openTerminal, locateEntry, forgetLocation, CATALOG,
} from './catalog.mjs'
export {
  TOOLS, locateTool, fallbackCommand, signedIn, toolStatus,
  installPlan, installJob, startInstall, openSignIn,
} from './setup.mjs'
export {
  createTreasury, costOf, savedOf, parseOutput, estimateTokens, priceOf, DEFAULT_PRICES,
} from './treasury.mjs'
export { createAnnals } from './annals.mjs'
export { createWiki } from './wiki.mjs'
export { autoStaff, staffingDiff } from './staffing.mjs'
export { resolveWorkflow, WORKFLOW_TEMPLATES } from './workflows.mjs'
export { impactOf, analyzeImpact } from './impact.mjs'
export { modernize, MODERN_ROLE_TEXT, GLOSSARY } from './modern.mjs'
export {
  MINISTRIES, ministriesOf, draftPrompt, reviewPrompt, taskPrompt, inspectPrompt,
  fixPrompt, recheckPrompt, redraftDelta, rereviewDelta, retryDelta, jsonReminder,
  lazySignal, extractJson, splitHandoff, pressureOf, historianPrompt,
} from './prompts.mjs'
export {
  runAgent, probeAgent, resolveCommand, findDshCli, PLUGIN_DIR, READ_FILE, AFTER_STDIN,
} from './adapters.mjs'
export {
  REGIMES, REGIME_TEXT, OFFICES, holderOf, regimeOf, actualRegimeOf, powerOf,
  POWERS, familyOf, levelOf, puppetIndex, puppetVerdict,
} from './regime.mjs'
export {
  LOCALES, STYLES, normalizeLocale, langOf, isModern, voiceOf, voiced,
  MINISTRY_IDS, WATCH_IDS, ROLE_IDS, ROLE_TEXT,
  roleTitle, roleDuty, tr, fail, errorText, CourtError,
} from './i18n.mjs'

export const ENGINE_B_VERSION = '2.0.0-alpha'
