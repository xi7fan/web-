/* ============================================================
 * R03 提用出库 & 验收归库 —— 模拟数据（全组统一接口格式）
 * ------------------------------------------------------------
 * collections  藏品档案：来自 R02 入藏建账的产出（只读，本模块只改 status / store）
 *   regNo     总登记号（R02 生成，一件一号）      tempNo 临时编号（未建账时）
 *   name/category/era  名称/类别/年代
 *   store     当前库位（出库后归库会更新）
 *   status    在库 | 出库中 | 未建账
 *
 * requests     提用申请（审批环节的产出，本模块只读 + 回写流程状态）
 *   reqNo 申请单号 / regNo 关联藏品 / purpose 提用事由 / applicant 申请部门与人
 *   approval 审批状态：已通过 | 待审批 | 已驳回 / approver 审批人 / approvedAt 审批时间
 *   voucher 提用凭证号 / expectBack 预计归还日期
 *   status 流程状态：待出库 | 已出库 | 已归库
 *
 * outRecords   出库单（R03 产出，供 R04 盘点、R05 统计读取）
 *   id CK-YYYYMMDD-序号 / regNo / reqNo / outTime 出库时间 / purpose 去向
 *   voucher 凭证号 / handover 点交人 / witness 监交人 / dueDate 应还日期
 *   operator 办理人 / state 未归库 | 已归库 / returnedAt 实际归库时间
 *
 * returnRecords 归库验收单（R03 产出）
 *   id GK-YYYYMMDD-序号 / outId 关联出库单 / regNo / returnTime 归库时间
 *   result 验收结论（完好无损 | 轻微磨损 | 存在损伤）/ damage 损伤差异说明
 *   store 归库后库位（更新到藏品档案）/ checker 验收人 / overdueDays 超期天数
 * ============================================================ */
window.SEED = {
  collections: [
    { regNo: 'WW-2026-0001', tempNo: '', name: '青釉瓷碗', category: '瓷器', era: '北宋', store: '一号库房 A区 03架 02层', status: '出库中' },
    { regNo: 'WW-2026-0002', tempNo: '', name: '清代青花缠枝莲纹碗', category: '瓷器', era: '清乾隆', store: '一号库房 A区 02架 01层', status: '在库' },
    { regNo: 'WW-2026-0003', tempNo: '', name: '汉代灰陶罐', category: '陶器', era: '东汉', store: '二号库房 B区 01架 03层', status: '在库' },
    { regNo: 'WW-2026-0004', tempNo: '', name: '宋代青瓷盏', category: '瓷器', era: '南宋', store: '一号库房 A区 03架 01层', status: '在库' },
    { regNo: 'WW-2026-0005', tempNo: '', name: '战国青铜剑', category: '金属器', era: '战国', store: '二号库房 C区 05架 01层', status: '在库' },
    { regNo: 'WW-2026-0006', tempNo: '', name: '民国木雕花板', category: '竹木器', era: '民国', store: '二号库房 C区 06架 01层', status: '在库' },
    { regNo: '', tempNo: 'LS-2026-0018', name: '清代粉彩笔筒', category: '瓷器', era: '清光绪', store: '待定', status: '未建账' }
  ],

  requests: [
    {
      reqNo: 'TY-2026-0905-01', regNo: 'WW-2026-0001', name: '青釉瓷碗',
      purpose: '馆内展陈「宋元陶瓷通史展」', applicant: '陈列部 李梅',
      approval: '已通过', approver: '王建国', approvedAt: '2026-09-06 10:20',
      voucher: 'PZ-2026-1104-02', expectBack: '2026-11-30', status: '已出库'
    },
    {
      reqNo: 'TY-2026-0912-01', regNo: 'WW-2026-0004', name: '宋代青瓷盏',
      purpose: '馆内展陈「茶器与生活」', applicant: '陈列部 李梅',
      approval: '已通过', approver: '王建国', approvedAt: '2026-09-13 09:05',
      voucher: 'PZ-2026-1215-05', expectBack: '2027-01-15', status: '待出库'
    },
    {
      reqNo: 'TY-2026-1008-02', regNo: 'WW-2026-0002', name: '清代青花缠枝莲纹碗',
      purpose: '馆外借展「省博明清瓷器联展」', applicant: '交流部 周航',
      approval: '已通过', approver: '王建国', approvedAt: '2026-10-09 15:40',
      voucher: 'PZ-2026-1218-01', expectBack: '2027-03-31', status: '待出库'
    },
    {
      reqNo: 'TY-2026-1215-03', regNo: 'WW-2026-0005', name: '战国青铜剑',
      purpose: '科研拍摄（X 射线探伤）', applicant: '文物保护部 刘毅',
      approval: '待审批', approver: '', approvedAt: '',
      voucher: 'PZ-2026-1215-09', expectBack: '2027-01-10', status: '待出库',
      rejectReason: '审批流程尚未走完，尚未取得提用凭证'
    },
    {
      reqNo: 'TY-2026-1216-04', regNo: 'WW-2026-0003', name: '汉代灰陶罐',
      purpose: '馆内展陈「汉代生活图景」', applicant: '陈列部 李梅',
      approval: '已驳回', approver: '王建国', approvedAt: '2026-12-17 11:10',
      voucher: 'PZ-2026-1216-03', expectBack: '2027-02-28', status: '待出库',
      rejectReason: '提用事由不充分，请补充展陈方案与借展协议后重新提交'
    },
    {
      reqNo: 'TY-2026-1218-05', regNo: '', name: '清代粉彩笔筒',
      purpose: '馆内展陈「清代文房清供」', applicant: '陈列部 李梅',
      approval: '已通过', approver: '王建国', approvedAt: '2026-12-18 16:30',
      voucher: 'PZ-2026-1218-06', expectBack: '2027-02-20', status: '待出库'
    },
    {
      reqNo: 'TY-2026-1120-06', regNo: 'WW-2026-0006', name: '民国木雕花板',
      purpose: '修复保护（虫蛀加固）', applicant: '文物保护部 刘毅',
      approval: '已通过', approver: '王建国', approvedAt: '2026-11-20 09:00',
      voucher: 'PZ-2026-1119-03', expectBack: '2026-12-10', status: '已归库'
    }
  ],

  outRecords: [
    {
      id: 'CK-20261105-001', reqNo: 'TY-2026-0905-01', regNo: 'WW-2026-0001', name: '青釉瓷碗',
      outTime: '2026-11-05T09:30', purpose: '馆内展陈', voucher: 'PZ-2026-1104-02',
      handover: '张卫东', witness: '陈立', dueDate: '2026-11-30',
      note: '陈列部现场点交，展柜钥匙移交陈列部保管', operator: '张卫东',
      state: '未归库', returnedAt: '', createdAt: '2026-11-05T09:32:00'
    },
    {
      id: 'CK-20261120-002', reqNo: 'TY-2026-1120-06', regNo: 'WW-2026-0006', name: '民国木雕花板',
      outTime: '2026-11-20T10:00', purpose: '修复保护', voucher: 'PZ-2026-1119-03',
      handover: '张卫东', witness: '刘毅', dueDate: '2026-12-10',
      note: '送保护修复室，虫蛀部位加固', operator: '张卫东',
      state: '已归库', returnedAt: '2026-12-08T15:20', createdAt: '2026-11-20T10:02:00'
    }
  ],

  returnRecords: [
    {
      id: 'GK-20261208-001', outId: 'CK-20261120-002', regNo: 'WW-2026-0006', name: '民国木雕花板',
      returnTime: '2026-12-08T15:20', result: '轻微磨损',
      damage: '右侧边角新增轻微磨痕，已拍照留档并转修复登记', 
      store: '二号库房 C区 06架 01层', checker: '张卫东', operator: '张卫东',
      overdueDays: 0, createdAt: '2026-12-08T15:22:00'
    }
  ]
};
