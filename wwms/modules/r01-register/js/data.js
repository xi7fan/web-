/* ============================================================
 * R01 基础资料登记 —— 模拟数据（全组统一接口格式）
 * ------------------------------------------------------------
 * 本模块只产出「待入藏资料」（registrations），不生成总登记号。
 * 总登记号由 R02 入藏建账时生成，一件一号、确认后不得复用；
 * R02 办理完成后把 regNo 回写到本表的对应记录（status：未建账 → 在库）。
 *
 * status 取值严格遵循《集成约定》二·3：在库 | 出库中 | 未建账（全组一套，不另起名）。
 * R01 自己的「资料是否齐全」不写进 status，另存布尔字段 ready：
 *   ready:false → 界面显示「未建账 · 待补全」，不允许提交 R02
 *   ready:true  → 界面显示「未建账 · 待入藏」，可提交 R02 入藏建账
 *
 * registrations  待入藏资料（R01 产出，供 R02 建账核对）
 *   tempNo     临时编号 LS-YYYY-序号（R01 自动生成，待入藏期间唯一标识）
 *   name       藏品名称（必填）
 *   category   类别：瓷器 | 陶器 | 金属器 | 竹木器 | 织绣 | 书画 | 玉石器 | 其他
 *   era        年代（如 北宋、清光绪、战国）
 *   texture    质地（如 瓷质、青铜、丝质）
 *   sourceType 征集方式：旧藏 | 征集 | 拨交 | 捐赠 | 考古发掘 | 其他
 *   sourceUnit 来源单位 / 持有人
 *   source     来源说明（入馆经过、原编号等）
 *   size       尺寸重量
 *   condition  完残程度
 *   image      藏品图片（本地上传后转 dataURL 存在浏览器里，可为空）
 *   keeper     登记人
 *   regTime    登记时间
 *   status     在库 | 出库中 | 未建账（只允许这三个值）
 *   ready      资料是否齐全（R01 私有字段，不属于全组状态）
 *   regNo      总登记号（R02 回写，未建账为空）
 *   note       备注
 *   updatedAt  最后更新时间
 * ============================================================ */
window.R01_SEED = {
  lastSeq: 21,
  registrations: [
    {
      tempNo: 'LS-2026-0012', name: '民国木雕花板', category: '竹木器', era: '民国',
      texture: '木质', sourceType: '旧藏', sourceUnit: '本馆旧藏移交',
      source: '馆内旧藏，1985 年入馆，原陈设于二号库房 C 区',
      size: '长 62cm × 宽 28cm × 厚 3cm', condition: '基本完整，右侧边角轻微磨痕',
      image: '', keeper: '李静', regTime: '2026-12-02 09:15',
      status: '在库', ready: true, regNo: 'WW-2026-0006',
      note: '已在 R02 完成入藏建账，正式档案见 R02 / R03',
      updatedAt: '2026-12-03 10:20'
    },
    {
      tempNo: 'LS-2026-0009', name: '汉代灰陶罐', category: '陶器', era: '东汉',
      texture: '陶质', sourceType: '拨交', sourceUnit: '省博物馆调拨',
      source: '省馆 2024 年调拨，原编号 省博-藏-2210',
      size: '高 31cm，腹径 22cm', condition: '完整，腹部有土沁',
      image: '', keeper: '李静', regTime: '2026-10-08 14:05',
      status: '在库', ready: true, regNo: 'WW-2026-0003',
      note: '已建账，现存放二号库房 B 区 01架 03层',
      updatedAt: '2026-10-10 09:40'
    },
    {
      tempNo: 'LS-2026-0018', name: '清代粉彩笔筒', category: '瓷器', era: '清光绪',
      texture: '瓷质', sourceType: '征集', sourceUnit: '城南古玩市场 · 刘氏旧藏',
      source: '民间征集，2026 年 11 月入馆，待办理入藏手续',
      size: '高 12.5cm，口径 9.8cm', condition: '口沿有 0.5cm 冲线，其余完整',
      image: '', keeper: '李静', regTime: '2026-12-19 15:40',
      status: '未建账', ready: true, regNo: '',
      note: '提用申请 TY-2026-1218-05 已通过，须先在本模块资料齐全后到 R02 建账',
      updatedAt: '2026-12-19 15:40'
    },
    {
      tempNo: 'LS-2026-0019', name: '战国青铜戈', category: '金属器', era: '战国',
      texture: '青铜', sourceType: '考古发掘', sourceUnit: '市考古研究所 · 2026 年度发掘',
      source: '', size: '长 21cm，援宽 3.2cm', condition: '表面有绿锈，援部残缺约 1cm',
      image: '', keeper: '李静', regTime: '2026-12-20 10:05',
      status: '未建账', ready: false, regNo: '',
      note: '来源说明未填写，发掘简报待补',
      updatedAt: '2026-12-20 10:05'
    },
    {
      tempNo: 'LS-2026-0020', name: '汉代灰陶仓', category: '陶器', era: '东汉',
      texture: '陶质', sourceType: '拨交', sourceUnit: '省博物馆调拨',
      source: '省馆 2026 年度调拨，原编号 省博-藏-4471，附调拨清单一份',
      size: '高 28cm，腹径 18cm', condition: '完整，仓盖可开启',
      image: '', keeper: '李静', regTime: '2026-12-20 11:20',
      status: '未建账', ready: true, regNo: '',
      note: '资料齐全，可直接办理入藏建账',
      updatedAt: '2026-12-20 11:20'
    },
    {
      tempNo: 'LS-2026-0021', name: '清代刺绣荷包', category: '织绣', era: '清中期',
      texture: '', sourceType: '捐赠', sourceUnit: '市民 王女士 捐赠',
      source: '社会捐赠，2026 年 12 月，附捐赠意向书',
      size: '长 11cm，宽 7cm', condition: '绣线局部褪色，无破损',
      image: '', keeper: '李静', regTime: '2026-12-21 09:30',
      status: '未建账', ready: false, regNo: '',
      note: '质地细目与实物照片待补',
      updatedAt: '2026-12-21 09:30'
    }
  ]
};
