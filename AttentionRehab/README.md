# 注意力康复训练系统（行为干预版）

一个可运行、可扩展的注意力评估与训练原型系统。前端为原生 HTML/CSS/JS（零构建、零 CDN 依赖），后端为 Python FastAPI + SQLite。

> 定位：课程设计 / 毕业设计 / 原型演示。不是医疗器械，不能用于临床诊断。

## 功能

- 登录鉴权 + 双端分离：
  - **患者端**：自助注册/登录，填/传资料、训练、看进度与评估报告
  - **康复师端**：患者管理、资料审核标注、出具评估报告、账号管理
- 角色与权限控制（患者 / 康复师 / 管理员），密码加盐哈希 + token 鉴权
- 患者档案管理（新建、列表、详情）
- 三类行为学任务：
  - **CPT 持续注意力测验**：看到目标字母 X 按键，测量漏报、误报、反应时与稳定性
  - **Go / No-Go 反应抑制**：绿色圆形按键、红色方块抑制，测量冲动控制
  - **Stroop 干扰抑制**：按文字颜色作答，测量干扰效应
- 自动评分（0-100）：信号检测论 d'、正确率、反应速度、反应稳定性 / 干扰量
- 自适应难度：得分 ≥85 升一级，<60 降一级（L1-L5）
- 干预方案：按最薄弱维度生成训练重点与家庭训练建议
- 数据看板：得分趋势图、任务维度对比、训练记录表
- 演示数据一键载入

## 目录结构

```
AttentionRehab/
├─ run.py                 # 启动入口
├─ requirements.txt
├─ start.bat              # Windows 双击启动
├─ backend/
│  ├─ main.py             # FastAPI 路由与业务逻辑
│  ├─ auth.py             # 密码哈希 + token 签发/鉴权
│  ├─ db.py               # SQLite 连接、建表、迁移
│  └─ scoring.py          # 指标计算、评分、干预建议
├─ frontend/
│  ├─ index.html          # 跳转到登录页
│  ├─ login.html          # 登录 / 患者注册
│  ├─ patient.html        # 患者端
│  ├─ therapist.html      # 康复师端
│  ├─ task.html           # 任务执行页
│  ├─ css/style.css
│  ├─ css/portal.css      # 双端门户样式
│  └─ js/                 # api / auth / login / patient / therapist / chart / task
├─ data/                  # 运行后生成 attention_rehab.db + uploads/
└─ screenshots/           # 界面截图（可选）
```

## 运行

要求 Python 3.10+。

```bat
cd /d D:\AttentionRehab
python -m pip install -r requirements.txt
python run.py
```

浏览器打开 <http://127.0.0.1:8000>。

如果 pip 访问外网较慢，可使用镜像：

```bat
python -m pip install fastapi uvicorn -i https://pypi.tuna.tsinghua.edu.cn/simple
```

Windows 下也可以直接双击 `start.bat`。

### 部署给别人

打包发给别人时，带上项目文件即可，但**不要带 `data/attention_rehab.db`**（本机患者数据）。
对方双击 `install.bat` 安装依赖，再双击 `start.bat` 启动。

更完整的检查清单（局域网访问、离线安装、备份迁移、常见问题）见 [DEPLOY.md](DEPLOY.md)。

## 账号与角色（v0.2）

| 账号 | 密码 | 角色 | 说明 |
| --- | --- | --- | --- |
| `admin` | `admin123` | 管理员 | 管理账号，可新增康复师账号 |
| `therapist` | `therapist123` | 康复师 | 患者管理、资料审核、出报告 |
| `patient` | `patient123` | 患者 | 演示患者，载入演示数据后可用 |

患者也可以点击登录页「患者注册」自助创建账号（注册即自动建档）。
登录后按角色自动跳转：患者 → `/patient.html`，康复师/管理员 → `/therapist.html`。

## 快速体验

1. 打开首页，点击「载入演示数据」→ 生成一位 9 岁演示患者和 8 条历史记录
2. 点击患者卡片「查看档案」→ 看趋势、干预方案与记录
3. 点击任意任务「开始」→ 完成 1-2 分钟训练 → 查看结果页
4. 返回档案页 → 新记录立即出现在表格和趋势图里

详细演示脚本见 [DEMO.md](DEMO.md)。

## 评分口径

| 任务 | 主要指标 | 得分构成 |
| --- | --- | --- |
| CPT / Go-NoGo | 命中、漏报、误报、d'、平均反应时、反应时标准差 | d' 35% + 正确率 25% + 速度 20% + 稳定性 20% |
| Stroop | 正确率、平均反应时、干扰量（不一致 - 一致） | 正确率 55% + 抗干扰 25% + 速度 20% |

- 反应速度：CPT/Go-NoGo 以 250ms 为满分、850ms 归零；Stroop 以 450ms 为满分
- d' 使用 `z(命中率) - z(误报率)`，比例截断到 0.01-0.99
- 难度等级 L1-L5 由最近一次得分自适应调整，并写入下一次训练

## API 一览

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| POST | `/api/auth/register` | 患者自助注册（建账号 + 建档） |
| POST | `/api/auth/login` | 登录，返回 token |
| GET | `/api/auth/me` | 当前登录用户信息 |
| GET | `/api/health` | 健康检查 |
| GET | `/api/overview` | 首页统计（康复师/管理员） |
| GET | `/api/tasks` | 任务元数据 |
| GET | `/api/patients` | 患者列表（康复师/管理员） |
| POST | `/api/patients` | 新建患者（康复师/管理员） |
| GET | `/api/patients/{id}` | 患者详情（本人或康复师/管理员） |
| DELETE | `/api/patients/{id}` | 删除患者及其记录 |
| GET | `/api/patients/{id}/sessions` | 训练记录，可按 `task_type` 过滤 |
| GET | `/api/patients/{id}/stats` | 趋势、维度汇总、干预方案 |
| POST | `/api/sessions` | 提交一次训练（原始试次，后端计算指标） |
| POST | `/api/patients/{id}/materials` | 提交资料（支持文件上传，multipart） |
| GET | `/api/patients/{id}/materials` | 资料列表 |
| POST | `/api/materials/{id}/review` | 审核/标注资料（康复师） |
| DELETE | `/api/materials/{id}` | 删除资料 |
| GET | `/api/patients/{id}/reports` | 评估报告列表 |
| POST | `/api/patients/{id}/reports` | 出具报告（康复师） |
| PUT | `/api/reports/{id}` | 编辑报告 |
| DELETE | `/api/reports/{id}` | 删除报告 |
| GET | `/api/users` | 账号列表（管理员） |
| POST | `/api/users` | 新增账号（管理员） |
| POST | `/api/demo/seed` | 载入演示数据（幂等） |

接口文档：启动后访问 <http://127.0.0.1:8000/docs>。

## 后续可扩展方向

- 家长端 / 周报推送、消息通知
- 更多范式：Flanker、N-back、视觉搜索、持续操作任务变体
- 量表评估（SNAP-IV、Conners）与多模态记录
- 训练计划日历、提醒、依从性统计
- 报告导出（PDF/Excel）、家长端周报
- 数据可视化升级（ECharts）与移动端适配
- 换成 PostgreSQL / MySQL，加入 Alembic 迁移
- 加入单元测试与 Playwright 端到端测试

## 说明

本项目仅用于学习、科研与产品原型演示，不构成医疗建议。若用于真实干预场景，请由专业人员评估并遵循相关伦理与隐私规范。
