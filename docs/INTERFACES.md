# 三省六部 v2.0 统一接口规范

> 版本：v2.0.0-alpha　｜　制定：2026-12-04　｜　状态：草案
> 目的：定义 Engine A (项目治理) 与 Engine B (编码编排) 共享的统一接口契约

---

## 1. 统一存储接口 (UnifiedStore)

### 1.1 核心数据模型

```typescript
// 统一工作项 - 融合 Project + Edict
interface WorkItem {
  id: string;
  type: 'project' | 'edict';
  subType: string;
  
  title: string;
  description: string;
  acceptance?: string;
  status: WorkItemStatus;
  priority: 'low' | 'normal' | 'high' | 'urgent';
  assignee?: string;
  department?: string;
  domain?: string;
  dependencies: string[];
  
  goal?: string;
  scope?: string;
  nonGoals?: string;
  startDate?: string;
  endDate?: string;
  milestones?: Milestone[];
  manager?: string;
  phase?: ProjectPhase;
  health?: ProjectHealth;
  
  dispatch?: DispatchInfo;
  result?: string;
  deliverables: Deliverable[];
  comments: Comment[];
  history: HistoryEntry[];
  blocked?: BlockInfo;
  
  createdAt: number;
  updatedAt: number;
  createdBy: string;
  revision: number;
}

type WorkItemStatus = 
  | 'backlog' | 'planned' | 'working' | 'review' | 'done'
  | 'queued' | 'running' | 'awaiting-input' | 'halted' | 'done' | 'archived';

interface Milestone {
  id: string;
  title: string;
  date: string;
  status: 'pending' | 'done' | 'overdue';
  acceptance?: string;
}

interface ProjectPhase {
  name: 'initiation' | 'planning' | 'execution' | 'monitoring' | 'closing';
  status: 'pending' | 'active' | 'done';
  gateResult?: 'pass' | 'fail' | 'pending';
}

interface ProjectHealth {
  overall: 'healthy' | 'warning' | 'attention' | 'closed';
  progress: number;
  blockers: number;
  overdueTasks: number;
  highRisks: number;
  costPressure: boolean;
}

interface DispatchInfo {
  state: 'idle' | 'running' | 'awaiting-input' | 'done' | 'error';
  roleId?: string;
  roleName?: string;
  sessionId?: string;
  provider?: string;
  model?: string;
  at?: number;
  error?: string;
  finishedAt?: number;
}

interface BlockInfo {
  reason: string;
  at: number;
  by: string;
}

interface Deliverable {
  id: string;
  title: string;
  kind: 'document' | 'plan' | 'report' | 'code' | 'test' | 'meeting' | 'file' | 'image' | 'audio' | 'patch' | 'artifact';
  content?: string;
  ref?: string;
  files: DeliverableFile[];
  createdAt: number;
  author: string;
}

interface DeliverableFile {
  name: string;
  path: string;
  mime: string;
  size: number;
  uploadedAt: number;
}

interface Comment {
  id: string;
  body: string;
  author: string;
  at: number;
}

interface HistoryEntry {
  at: number;
  by: string;
  status: string;
  note: string;
}
```

### 1.2 Store 接口契约

```typescript
interface UnifiedStore {
  initialize(): Promise<void>;
  close(): Promise<void>;
  
  projects: {
    list(): Promise<WorkItem[]>;
    get(id: string): Promise<WorkItem | null>;
    create(data: Partial<WorkItem>): Promise<WorkItem>;
    update(id: string, data: Partial<WorkItem>): Promise<WorkItem>;
    delete(id: string): Promise<void>;
    getCharter(projectId: string): Promise<Charter | null>;
    saveCharter(projectId: string, charter: Charter): Promise<void>;
    getWBS(projectId: string): Promise<WBSItem[]>;
    saveWBS(projectId: string, wbs: WBSItem[]): Promise<void>;
    getSchedule(projectId: string): Promise<ScheduleData>;
    saveSchedule(projectId: string, schedule: ScheduleData): Promise<void>;
  };
  
  edicts: {
    list(filter?: { projectId?: string; status?: string }): Promise<WorkItem[]>;
    get(id: string): Promise<WorkItem | null>;
    create(data: Partial<WorkItem>): Promise<WorkItem>;
    update(id: string, data: Partial<WorkItem>): Promise<WorkItem>;
    delete(id: string): Promise<void>;
    dispatch(edictId: string, roleId: string): Promise<DispatchInfo>;
    submitReview(edictId: string, result: string, deliverables: Deliverable[]): Promise<void>;
    accept(edictId: string): Promise<void>;
    reject(edictId: string, reason: string): Promise<void>;
    getQueue(): Promise<QueueItem[]>;
    bumpQueue(edictId: string): Promise<void>;
    withdrawQueue(edictId: string): Promise<void>;
  };
  
  shared: {
    knowledge: {
      search(query: string, options?: { category?: string; limit?: number }): Promise<KnowledgeEntry[]>;
      get(id: string): Promise<KnowledgeEntry | null>;
      listCategories(): Promise<string[]>;
    };
    treasury: {
      getSummary(): Promise<TreasurySummary>;
      recordCall(data: CostRecord): Promise<void>;
      getBudget(): Promise<BudgetConfig>;
      setBudget(config: BudgetConfig): Promise<void>;
    };
    annals: {
      addLesson(lesson: Lesson): Promise<void>;
      getLessons(filter?: { projectId?: string }): Promise<Lesson[]>;
    };
    wiki: {
      addEntry(entry: WikiEntry): Promise<void>;
      search(query: string): Promise<WikiEntry[]>;
    };
  };
  
  staffing: {
    listRoles(): Promise<RoleConfig[]>;
    getRole(roleId: string): Promise<RoleConfig | null>;
    saveRole(config: RoleConfig): Promise<void>;
    autoStaff(): Promise<StaffingResult>;
  };
  
  treasury: {
    getSummary(): Promise<TreasurySummary>;
    recordCall(record: CostRecord): Promise<void>;
    getBudget(): Promise<BudgetConfig>;
    setBudget(config: BudgetConfig): Promise<void>;
    checkBudget(): Promise<BudgetCheckResult>;
  };
  
  annals: {
    addLesson(lesson: Lesson): Promise<void>;
    getLessons(filter?: { projectId?: string }): Promise<Lesson[]>;
  };
  
  wiki: {
    addEntry(entry: WikiEntry): Promise<void>;
    search(query: string): Promise<WikiEntry[]>;
    get(id: string): Promise<WikiEntry | null>;
  };
  
  transaction<T>(fn: (tx: Transaction) => Promise<T>): Promise<T>;
  persist(): Promise<void>;
  backup(): Promise<string>;
  restore(backupPath: string): Promise<void>;
}
```

---

## 2. 统一 GitOps 接口 (GitOps)

```typescript
interface GitOps {
  getRepoRoot(): string;
  isGitRepo(path: string): Promise<boolean>;
  getCurrentBranch(): Promise<string>;
  getStatus(): Promise<GitStatus>;
  
  worktrees: {
    createProjectWorktree(projectId: string, branchName: string): Promise<WorktreeInfo>;
    removeProjectWorktree(projectId: string): Promise<void>;
    listProjectWorktrees(): Promise<WorktreeInfo[]>;
    
    createEdictWorktree(edictId: string, branchName: string): Promise<WorktreeInfo>;
    removeEdictWorktree(edictId: string): Promise<void>;
    listEdictWorktrees(projectId?: string): Promise<WorktreeInfo[]>;
    
    getWorktreePath(id: string): string;
    getWorktreeBranch(id: string): string;
  };
  
  branches: {
    create(branchName: string, from?: string): Promise<void>;
    delete(branchName: string, force?: boolean): Promise<void>;
    merge(fromBranch: string, intoBranch: string, options?: MergeOptions): Promise<MergeResult>;
    rebase(branchName: string, ontoBranch: string): Promise<void>;
  };
  
  changes: {
    getEdictChanges(edictId: string, since: number): Promise<FileChange[]>;
    getProjectChanges(projectId: string, since: number): Promise<FileChange[]>;
    getDiff(filePath: string, options?: DiffOptions): Promise<string>;
  };
  
  patches: {
    generateEdictPatch(edictId: string): Promise<string>;
    applyPatch(patch: string, targetPath: string): Promise<ApplyResult>;
    createMergeRequest(edictId: string): Promise<MergeRequest>;
    mergeEdict(edictId: string, seal: boolean): Promise<MergeResult>;
    rejectEdict(edictId: string, reason: string): Promise<void>;
  };
}

interface WorktreeInfo {
  id: string;
  path: string;
  branch: string;
  type: 'project' | 'edict';
  ownerId: string;
  createdAt: number;
  lastActiveAt: number;
}

interface FileChange {
  file: string;
  add: number;
  del: number;
  mtime: number;
  size: number;
  type: 'added' | 'modified' | 'deleted' | 'renamed';
}
```

---

## 3. 统一 I18n/Regime 接口

```typescript
type Locale = 'zh' | 'en';
type Style = 'ancient' | 'modern';
type Regime = 'tang' | 'roman' | 'modern' | 'minimal';

interface I18nRegime {
  locale: Locale;
  style: Style;
  regime: Regime;
  
  setLocale(locale: Locale): void;
  getLocale(): Locale;
  
  setStyle(style: Style): void;
  getStyle(): Style;
  
  setRegime(regime: Regime): void;
  getRegime(): Regime;
  
  getVoiceKey(): string;
  
  t(key: string, params?: Record<string, string>): string;
  tRich(key: string, params?: Record<string, string>): React.ReactNode;
  
  regimeLabels: {
    roles: Record<string, { title: { zh: string; en: string }; gloss?: { zh: string; en: string } }>;
    actions: Record<string, { zh: string; en: string }>;
    flowSteps: Array<{ id: string; label: { zh: string; en: string }; icon: string }>;
  };
  
  onChange(listener: (state: { locale: Locale; style: Style; regime: Regime }) => void): () => void;
}
```

---

## 4. 统一 Client 组件接口

```typescript
interface SSLComponents {
  Card: React.FC<{ children: React.ReactNode; className?: string; isAuto?: boolean; fullWidth?: boolean; onClick?: () => void }>;
  Stat: React.FC<{ label: string; value: string | number; variant?: 'normal' | 'warn' | 'seal' | 'ok' | 'err'; trend?: 'up' | 'down' | 'neutral' }>;
  Pill: React.FC<{ children: React.ReactNode; variant?: 'normal' | 'warn' | 'ok' | 'err' | 'seal' | 'info' | 'plain'; dot?: boolean; pulse?: boolean }>;
  Flow: React.FC<{ steps: Array<{ id: string; label: string; status: 'pending' | 'active' | 'done' | 'halted'; icon?: string }>; orientation?: 'horizontal' | 'vertical' }>;
  RoleCard: React.FC<{ role: RoleConfig; isLive?: boolean; isVacant?: boolean; onEdit?: (role: RoleConfig) => void; onDelete?: (roleId: string) => void; onModelChange?: (roleId: string, model: string) => void; onEffortChange?: (roleId: string, effort: string) => void }>;
  Progress: React.FC<{ value: number; variant?: 'normal' | 'warn' | 'ok' | 'seal'; showLabel?: boolean; animated?: boolean }>;
  Modal: React.FC<{ isOpen: boolean; onClose: () => void; title?: string; children: React.ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' | 'wide'; footer?: React.ReactNode }>;
  Tabs: React.FC<{ tabs: Array<{ id: string; label: string; count?: number; badge?: 'warn' | 'seal' }>; activeTab: string; onChange: (id: string) => void; subTabs?: Array<{ id: string; label: string; onClick: () => void }> }>;
  Button: React.FC<{ children: React.ReactNode; onClick?: () => void; variant?: 'primary' | 'seal' | 'danger' | 'ghost' | 'default'; size?: 'sm' | 'md' | 'lg'; disabled?: boolean; loading?: boolean; fullWidth?: boolean; icon?: React.ReactNode }>;
  Terminal: React.FC<{ lines: Array<{ type: 'stdout' | 'stderr' | 'system'; text: string; timestamp?: number }>; maxLines?: number; autoScroll?: boolean }>;
}
```

---

## 5. 统一 API 端点契约

```typescript
const API_PREFIX = '/sansheng-api';

const API_ENDPOINTS = {
  'GET /state': { response: UnifiedState },
  'GET /models': { response: ModelList },
  'GET /skills': { response: SkillList },
  'POST /upload': { request: FormData; response: UploadResult },
  'GET /attachment/list': { query: { kind: string; refId: string }; response: AttachmentList },
  'GET /attachment/download': { query: { path: string }; response: Blob },
  'POST /voice/transcribe': { request: FormData; response: TranscribeResult },
  'POST /pmi/search': { request: { query: string; category?: string; limit?: number }; response: SearchResult[] },
  'POST /pmi/get': { request: { id: string }; response: KnowledgeEntry },
  'GET /models/probe': { query: { force?: string }; response: ProbeResult },
  'POST /models/optimize': { request: { targetContext?: number }; response: OptimizeResult },
  'POST /chat/send': { request: ChatSendRequest; response: ChatSendResponse },
  
  // Engine A: 项目治理
  'POST /project/create': { request: CreateProjectRequest; response: Project },
  'POST /task/create': { request: CreateTaskRequest; response: Task },
  'POST /task/update': { request: UpdateTaskRequest; response: Task },
  'POST /task/deliverable': { request: AddDeliverableRequest; response: Deliverable },
  
  // Engine B: 编码编排
  'POST /edict/create': { request: CreateEdictRequest; response: Edict },
  'POST /edict/dispatch': { request: DispatchEdictRequest; response: DispatchInfo },
  'POST /edict/queue': { request: QueueEdictRequest; response: QueueItem },
  'POST /chancellor/dispatch': { request: DispatchBatchRequest; response: DispatchResult },
  'POST /chancellor/auto-staff': { response: StaffingResult },
  'GET /treasury/summary': { response: TreasurySummary },
  'GET /annals/lessons': { query: { projectId?: string }; response: Lesson[] },
}
```

---

## 6. 共享类型定义

```typescript
interface UnifiedState {
  schema: number;
  revision: number;
  updatedAt: number;
  config: { roles: Record<string, RoleConfig>; projects: ProjectSummary[]; edicts: EdictSummary[]; staffing: StaffingConfig };
  stats: { totalProjects: number; activeProjects: number; totalEdicts: number; runningEdicts: number; queueLength: number };
}

interface RoleConfig {
  id: string;
  name: { zh: string; en: string };
  department?: string;
  model?: { provider: string; model: string };
  skills: string[];
  prompt?: string;
  concurrency?: number;
  enabled: boolean;
  adapter?: 'cli' | 'manual' | 'dsh';
  command?: string;
  args?: string[];
  modelArgs?: string[];
  execArgs?: string[];
  autoArgs?: string[];
  models?: string[];
  timeoutMs?: number;
  traits?: string[];
  outputFormat?: string;
  formatArgs?: string[];
  resumeArgs?: string[];
  efforts?: string[];
  effortArgs?: string[];
}
```

---

## 7. 实施优先级

| 优先级 | 接口模块 | 依赖 | 预估工时 |
|---|---|---|---|
| P0 | UnifiedStore (核心数据模型) | 无 | 2 天 |
| P0 | GitOps (Worktree 管理) | UnifiedStore | 2 天 |
| P0 | I18nRegime (4套朝制) | 无 | 1 天 |
| P1 | SSLComponents (共享组件库) | I18nRegime | 2 天 |
| P1 | API 端点统一 | UnifiedStore | 2 天 |
| P1 | Client 双视图路由 | SSLComponents | 2 天 |
| P2 | Engine B 核心模块移植 | UnifiedStore + GitOps | 5 天 |
| P2 | Treasury/Annals/Wiki | UnifiedStore | 3 天 |
| P3 | 双引擎联动 | 以上全部 | 3 天 |