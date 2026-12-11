/**
 * 测试样例库 - 让用户在编码编排板块看到实际执行效果
 *
 * 每个样例包含：
 *   id / name / category / icon — 展示信息
 *   brief                       — 圣意（会真的下旨成奏折）
 *   criteria                    — 验收标准
 *   mode                        — 朝制：standard / express
 *   workspace                   — 工作目录（可选）
 *   steps                       — 预期执行链路（仅演示，不参与实际调度）
 *   expected                    — 预期产出说明
 *   note                        — 使用提示
 */

/** @type {Array<{id:string,name:string,category:string,icon:string,brief:string,criteria:string,mode:string,steps:string[],expected:string,note:string}>} */
export const SAMPLES = [
  {
    id: 'fix-bug',
    name: '修一个线上故障',
    category: '急递',
    icon: '🔥',
    brief: '线上登录接口返回 500，定位根因并修复，补一条回归测试',
    criteria: '错误不再复现；新增回归测试覆盖该场景；改动附带说明',
    mode: 'express',
    steps: [
      { role: 'war', label: '兵部·定位并修复', detail: '读代码、找根因、改代码' },
      { role: 'justice', label: '刑部·补回归测试', detail: '写测试并验证通过' },
      { role: 'yushi', label: '御史·巡查产出', detail: '确认产出真实存在' },
    ],
    expected: '产出：修复后的代码 + 回归测试 + 改动清单；批红后合并进工作分支',
    note: '急递模式：跳过拟旨与封驳，直接派给兵部，1 次模型调用起，最快看到结果',
  },
  {
    id: 'write-doc',
    name: '写一份说明文档',
    category: '常朝',
    icon: '📝',
    brief: '为 README 补一节安装说明，覆盖 npm 安装与从源码安装两种方式',
    criteria: '安装步骤可复现；命令与实际路径一致；中英双语各一版',
    mode: 'standard',
    steps: [
      { role: 'zhongshu', label: '中书省·拟旨', detail: '拆出步骤与验收要点' },
      { role: 'menxia', label: '门下省·封驳', detail: '另一家工具交叉审查方案' },
      { role: 'rites', label: '礼部·撰写', detail: '产出文档正文' },
      { role: 'yushi', label: '御史·巡查', detail: '核对命令与路径是否真实' },
      { role: 'menxia', label: '门下省·复核', detail: '最终验收' },
    ],
    expected: '产出：README 改动 + 验收结论；需你批红才合并',
    note: '标准流程：拟旨→封驳→执行→巡查→复核，完整走一遍三省六部',
  },
  {
    id: 'refactor',
    name: '重构一个模块',
    category: '常朝',
    icon: '🏗️',
    brief: '把设置页的表单校验抽成独立 hook，保持行为不变',
    criteria: '重构前后行为一致；hook 可复用；无重复校验逻辑',
    mode: 'standard',
    steps: [
      { role: 'zhongshu', label: '中书省·拟旨', detail: '分析依赖与拆分边界' },
      { role: 'menxia', label: '门下省·封驳', detail: '审查重构风险' },
      { role: 'war', label: '兵部·实施', detail: '抽 hook 并改调用点' },
      { role: 'justice', label: '刑部·测试审查', detail: '验证行为一致' },
      { role: 'works', label: '工部·界面核对', detail: '确认表单交互无回归' },
      { role: 'yushi', label: '御史·巡查', detail: '逐件核对产出' },
    ],
    expected: '产出：重构后的代码 + 测试核对 + 改动清单',
    note: '多部并行：兵部、刑部、工部按依赖并行办差，御史逐件巡查',
  },
  {
    id: 'review-change',
    name: '审查一批改动',
    category: '常朝',
    icon: '🔍',
    brief: '审查当前分支相对主干的全部改动，指出缺陷、风险与改进建议',
    criteria: '逐文件给出结论；缺陷需可复现；按严重程度排序',
    mode: 'standard',
    steps: [
      { role: 'zhongshu', label: '中书省·拟审查方案', detail: '确定审查范围与维度' },
      { role: 'menxia', label: '门下省·交叉审查', detail: '另一家工具独立审查' },
      { role: 'justice', label: '刑部·质量把关', detail: '按清单逐项核对' },
      { role: 'yushi', label: '御史·巡查', detail: '确认每项结论有据' },
    ],
    expected: '产出：审查报告（缺陷/风险/建议），不改代码',
    note: '最适合验证「异家来审」：拟旨与封驳由不同工具承担',
  },
  {
    id: 'batch',
    name: '一次交办几件事',
    category: '丞相府',
    icon: '📋',
    brief: '帮我把这几件事办了：\n1. 修好登录接口的 500 错误\n2. 给 README 补安装说明\n3. 把设置页表单校验抽成 hook',
    criteria: '三件事各自可验收；互不阻塞的并行办',
    mode: 'standard',
    steps: [
      { role: 'chancellor', label: '丞相府·拆单分拣', detail: '拆成 3 道旨，急件优先' },
      { role: 'queue', label: '候旨队列', detail: '满员排队，急件先办' },
      { role: 'war', label: '兵部·修接口', detail: '第一道旨' },
      { role: 'rites', label: '礼部·写文档', detail: '第二道旨' },
      { role: 'works', label: '工部·抽 hook', detail: '第三道旨' },
    ],
    expected: '产出：3 份独立产出，各自隔离在独立 worktree，可分别批红',
    note: '体现 Router–Worker：一摞事拆成多道旨，拆单排队全耗 0 token',
  },
  {
    id: 'local-model',
    name: '用本机模型办差',
    category: '离线',
    icon: '🏠',
    brief: '用本机模型把这段中文说明整理成三条要点，不调用云端',
    criteria: '输出为三条要点；全程离线；不消耗云端额度',
    mode: 'express',
    steps: [
      { role: 'rites', label: '礼部·本机办理', detail: 'Bionic 本机模型直连' },
      { role: 'yushi', label: '御史·确认产出', detail: '检查是否为空' },
    ],
    expected: '产出：三条要点；国库里只记本机 token，不计云端费用',
    note: '本机模型适合可接受分钟级延迟的离线场景',
  },
]

/** 按分类分组，便于界面渲染 */
export function samplesByCategory() {
  const groups = new Map()
  for (const sample of SAMPLES) {
    const list = groups.get(sample.category) || []
    list.push(sample)
    groups.set(sample.category, list)
  }
  return [...groups.entries()].map(([category, items]) => ({ category, items }))
}

/** 查一个样例 */
export function sampleById(id) {
  return SAMPLES.find(item => item.id === id) || null
}

export default SAMPLES
