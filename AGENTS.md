# ImageConfusion

基于 Gilbert 空间填充曲线的图片混淆工具。

---

## 1. 核心技术栈

| 项目 | 选型 |
|---|---|
| 编程语言 | TypeScript |
| 运行时 | Bun（bun run dev、bun test） |
| HTTP 框架 | Hono |
| 图像处理 | sharp |
| 包管理器 | pnpm（pnpm install、pnpm-lock.yaml） |
| 项目组织 | pnpm workspace（server/、client/） |
| 前端 | Vue 3 + Vite 8 + PhotoSwipe + Vue Router |
| 项目类型 | 服务端图片混淆工具 + Vue 3 前端 SPA |
| 核心约束 | 逐像素混淆，无损/有损可选输出；Vue 3 前端 SPA |

## 2. 环境搭建与开发流程

### 依赖安装

```bash
pnpm install
```

安装后运行 `bun run dev` 即可启动。sharp 的 native 二进制会在 pnpm 安装时自动编译。

> 生产环境可跳过构建脚本：`pnpm install --ignore-scripts`，但需确保 sharp 的二进制已提前就位。

### 本地开发

```bash
bun run dev              # 同时启动后端 http://localhost:3000 和前端 http://localhost:5173
bun run dev:server       # 仅后端 http://localhost:3000（带 --hot 热重载）
bun run dev:client       # 仅前端 http://localhost:5173
```

### 运行测试

```bash
bun test                 # 跑所有测试
bun test --watch         # 监听模式
bun test <pattern>       # 按文件名匹配（如 bun test gallery）
```

### 构建检查

构建部署前需执行：

```bash
bun test
bun lint
git status --short
git ls-files | grep -iE '\.(zip|env|db|sqlite|log)$|node_modules|tmp|storage|coverage'
```

确保无 lint 错误、测试通过、无敏感文件待提交后方可构建。

### 多包结构

```
ImageConfusion/
├── server/          # Hono 后端（server/package.json）
├── client/          # Vue 3 前端（client/package.json）
├── storage/         # 用户漫画存储（.gitignore）
├── tmp/             # 临时解密缓存（.gitignore）
└── pnpm-workspace.yaml
```

> 环境变量 `IMAGE_CONFUSION_STORAGE_DIR`、`IMAGE_CONFUSION_TMP_DIR` 等可覆盖默认路径。

## 3. 第一性原理

- `(像素, 空间填充曲线)` → 重排列 → 图片
- encrypt 产出一个 ZIP，decrypt 消费一个 ZIP
- 所有处理在服务端完成，前端不执行混淆逻辑
- encrypt 有损（JPEG q95），decrypt 需要原始加密结果

## 4. 测试规范

### 执行命令

```bash
bun test
```

### 测试要求

- 核心算法（gilbert2d、encrypt、decrypt）必须有单元测试覆盖
- 服务端 API 端到端测试（上传 → 混淆 → 下载 → 解混淆 → 验证）
- 新增代码测试覆盖率 **≥ 80%**

### 测试配置须注意

`config.ts` 的 `STORAGE_DIR`、`TMP_DIR` 等是惰性函数（`() => string`），在首次访问时才读取环境变量。测试中如需覆盖存储路径，必须在 `import` 被测模块 **之前** 设置环境变量：

```typescript
// ✅ 正确：在 import 前设置 env var
process.env.IMAGE_CONFUSION_STORAGE_DIR = TEST_STORAGE
const storage = await import('./gallery-storage')

// ❌ 错误：先 import 再设 env var，config 已缓存
import * as storage from './gallery-storage'  // config 立即评估
process.env.IMAGE_CONFUSION_STORAGE_DIR = TEST_STORAGE  // 太晚了！
```

建议使用动态 `import()` 包裹测试环境变量的设置：

```typescript
let storage: typeof import('./gallery-storage')
beforeAll(async () => {
  process.env.IMAGE_CONFUSION_STORAGE_DIR = TEST_STORAGE
  storage = await import('./gallery-storage')
})
```

### 测试清理规则

测试中产生的任何临时文件必须在 `afterAll` 中清理干净：

- **`storage-test-*`** 测试存储目录：在 `afterAll` 中用 `rm(TEST_STORAGE, { recursive: true, force: true })` 删除
- **`tmp/gallery-*`** 解密会话缓存：调用 `cleanupDecryptSession(sessionId)` 或在 `afterAll` 中直接 `rm(tmpDir, { recursive: true, force: true })` 删除
- **`tmp/previews/*`** 预览缓存：通过 `deleteComic` 连带删除，或测试结束后手动清理
- **`tmp/` 下任何以 `gallery-`、`previews-`、`session-` 开头的测试临时目录**：均需在 `afterAll` 中清理

禁止在 `tmp/`、`storage-test-*`、`storage/` 中遗留测试文件。提交前执行以下命令验证无残留：

```bash
ls tmp/  # 应为空，或仅有预期的非测试目录
ls storage-test-* 2>/dev/null && echo "ERROR: test storage dirs left behind"  # 必须无输出
ls storage/ | wc -l  # 确认无异常增多
```

### 禁止行为

- 禁止跳过测试直接合并
- 禁止提交覆盖率下降的代码
- 禁止 mock 核心混淆逻辑进行测试（需测试真实像素排列结果）

## 5. 代码风格规范

- 使用 TypeScript strict 模式
- 使用 `type` 而非 `interface` 定义对象类型（项目统一风格）
- 函数参数超过 2 个时使用 options 对象
- 文件名使用 kebab-case（如 `gilbert.ts`, `confuse.ts`）
- 禁止使用 `any`，优先 `unknown`
- 异步操作使用 `async/await`，禁止裸 `.then()`

## 6. 调试与排错

### 日志

- 日志目录：`logs/`
- 按日期分区命名：`logs/2026-03-12.log`
- 日志级别：`INFO` / `WARN` / `ERROR`

### 常见问题

1. **开发服务启动失败**
   - 检查 3000 端口是否被占用：`netstat -ano | findstr :3000`
   - 或被占用时设置环境变量 `PORT=3001`
2. **sharp 安装失败**
   - pnpm v11+ 默认忽略构建脚本，需在 `pnpm-workspace.yaml` 中用 `onlyBuiltDependencies: [sharp]` 配置
   - 或运行 `pnpm approve-builds sharp` 批准
   - 如果 `node` 命令不可用，sharp 的构建脚本会报错，但预编译二进制通常能直接工作
3. **同一图片无法正确还原**
   - 检查混淆/解混淆使用同一 offset 和曲线算法
   - 确认图片经过解混淆后是否存储为有损格式导致数据丢失
4. **批量上传大体积文件时前端报 502 / connection was closed**
   - 根因为 Vite 代理在转发 `multipart/form-data` 时缓冲完整 body 才转发，连接空闲期间被 Bun 的 idleTimeout 掐断
   - 解决：大量上传端点直连 Bun 3000 端口，绕过 Vite 代理（见 `docs/architecture.md`）
   - 单张/少量文件不受影响，可继续走代理
5. **STOP 路由返回 200 而非 404**
   - 当前 `app.ts` 的 catch-all 路由在 `GET /api/unknown` 等路径返回 200 而非 404
   - 行为来自 `serveStatic()` 的 fallback 配置，尚未修复

## 7. 已知问题

### 已修复

| Bug | 文件 | 描述 | 修复状态 |
|-----|------|------|----------|
| 后端入口路径错误 | `package.json` | `dev:server` 指向不存在的 `src/server/index.ts` | ✅ 已修复 |
| docs 后端路径错误 | `docs/architecture.md`, `docs/setup.md` | 文档中后端模块路径使用 `src/server/` 前缀，但实际在 `src/` | ✅ 已修复 |
| save-from-batch 双读 body | `gallery-routes.ts:72-75` | `c.req.json()` 和 `c.req.formData()` 同时调用导致 body 被消费两次 | ✅ 已修复 |
| ReaderPage totalPages 未设置 | `ReaderPage.vue` | `totalPages` 始终为 0，解密返回值未传递到阅读器 | ✅ 已修复 |
| cleanup 路由被 /:id 吞掉 | `gallery-routes.ts` | `/:id` 在 `/cleanup` 之前注册，"cleanup" 被当 id 匹配 | ✅ 已修复 |
| ComicDetailPage 类型导入路径错误 | `ComicDetailPage.vue:4` | `../../types` 应为 `../types` | ✅ 已修复 |
| logSync 缺少文件写入 | `logger.ts:60-72` | `logSync` 检查了 log 目录存在性但从未真正写入文件 | ✅ 已修复 |
| metadata.json 被 extractZipBuffer 过滤 | `batch.ts:97`, `gallery-storage.ts` | `extractZipBuffer` 只返回图片文件，导致 `listComics`/`getComic` 永远读不到 metadata.json | ✅ 已修复 |
| 大体积上传 Vite 代理超时 | `useConfuse.ts`, `ConfusePage.vue`, `SaveAsComicModal.vue`, `NewComicModal.vue` | Vite 代理缓冲 `multipart/form-data` 而非流式转发，导致 Bun idleTimeout 掐断连接 | ✅ 已修复 |
| 测试存储隔离失效 | `config.ts`, `gallery-storage.test.ts` | `STORAGE_DIR` 是 const，测试设 env var 已来不及；改为惰性函数 `() => string` | ✅ 已修复 |
| 环境变量名不匹配 | `config.ts` | `resolvePath('STORAGE_DIR', ...)` 查找 `process.env.STORAGE_DIR`，但文档和测试用 `IMAGE_CONFUSION_STORAGE_DIR` | ✅ 已修复 |
| 测试占满 real storage | `gallery-storage.test.ts` | 测试向 `IMAGE_CONFUSION_STORAGE_DIR` 而非 `TEST_STORAGE` 写入，导致真实 `storage/` 被测试数据污染 | ✅ 已修复 |

### 待处理

| Bug | 文件 | 描述 | 影响 |
|-----|------|------|------|
| GET /api/unknown 不应返回 200 | `app.ts` | catch-all 兜底路由对 `GET /api/unknown` 返回 200 而非 404 | 低 |
| ConfusePage.vue 无测试覆盖 | `ConfusePage.vue` | 主混淆页面无组件测试 | 中 |
| gallery-storage coverBase64 生成时内存低效 | `gallery-storage.ts:59-64` | 封面解密先 raw 再转 Buffer 再 jpeg，可优化为直接 sharp pipe | 低 |

## 8. 对抗性审查

审查四维度：
1. **正确性**——是否按要求实现？
2. **安全性**——漏洞、暴露密钥、权限问题？
3. **Bug**——边界情况、错误处理、回归？
4. **事实**——声明、版本号、URL 是否可验证？

验证者必须执行命令收集证据。没有证据就没有 PASS。

结论：
- **PASS**——所有检查通过并有证据
- **FAIL**——发现问题，报告详情，最多重试 3 次
- **PARTIAL**——部分通过，其他无法验证

## 9. AI 安全与 Bug 审查强制规则

本节是给 Codex、Claude、Trae、Cursor 等 AI 代理使用的强制规则。执行代码修改、审查、提交、推送前必须逐条检查；没有命令证据不得声称安全。

### 9.1 绝对禁止提交的内容

以下路径和文件属于本地运行数据、隐私数据、临时产物或构建产物，禁止进入 Git 索引、提交和 GitHub：

- `storage/`
- `storage-repro-*/`
- `storage-test-*/`
- `tmp/`
- `logs/`
- `node_modules/`
- `dist/`
- `coverage/`
- `.env`, `.env.*`
- `*.log`
- `*.zip`
- `*.sqlite`, `*.db`
- 含用户上传图片、漫画 ZIP、解密结果、封面缓存、会话缓存的任何目录

如果确实需要提交示例数据，必须满足全部条件：

- 使用 `fixtures/` 或 `src/**/__fixtures__/` 下的最小化合成样本
- 文件不来自用户真实数据
- 文件大小合理，且用途写在测试或文档中
- 提交前明确说明"这是合成测试数据，不含用户内容"

### 9.2 Git 安全门禁

任何 AI 在提交、推送、创建 PR、声称"没有泄露"前，必须执行并汇报以下命令的关键结果：

```bash
git status --short
git diff --name-only
git diff --cached --name-only
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | grep -E '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

Windows PowerShell 环境下可以使用等价命令：

```powershell
git status --short
git diff --name-only
git diff --cached --name-only
git ls-files storage storage-repro-* tmp logs node_modules dist coverage
git ls-files | Select-String -Pattern '(^|/)(storage|tmp|logs|node_modules|dist|coverage)(/|$)|\.env|\.zip$|\.sqlite$|\.db$|\.log$'
```

判定规则：

- `git ls-files storage storage-repro-* tmp logs ...` 必须无输出
- 敏感文件扫描必须无输出，或仅输出经人工确认的合成 fixture
- `git status --short` 中不得出现未解释的删除、二进制文件、ZIP、数据库、日志、缓存目录
- 发现误提交后，禁止继续开发功能；必须先处理泄露风险

### 9.3 发现泄露时的应急流程

一旦发现 `storage/`、`storage-repro-*`、`storage-test-*`、用户上传文件、ZIP、日志、数据库或密钥进入 Git 历史，立即执行以下流程：

1. 停止功能开发，记录泄露路径和最近相关提交。
2. 将泄露路径加入 `.gitignore`，例如 `storage-repro-*/`。
3. 从当前索引和工作区移除泄露文件，不得保留在可提交状态。
4. 用 `git filter-repo` 优先清理历史；若不可用，才使用 `git filter-branch`。
5. 清理后执行 `git log --all --stat -- <泄露路径>` 和 `git ls-files <泄露路径>` 验证无输出。
6. 如已推送到远端，必须使用 `git push --force-with-lease` 覆盖远端历史。
7. 如果文件包含真实用户数据或密钥，按泄露处理：通知用户、轮换密钥、重新生成数据。

禁止只删除当前工作区文件后声称已解决；进入 Git 历史的文件必须清理历史。

### 9.4 Bug 检查流程

审查或修改代码时必须按以下顺序检查：

1. **输入边界**：空文件、坏图片、空 ZIP、损坏 ZIP、非图片文件、大文件、中文文件名、子目录文件名。
2. **像素正确性**：encrypt/decrypt 是否使用同一 `width`、`height`、`channels`、offset 和 Gilbert 曲线。
3. **格式一致性**：上传、批量、画廊、阅读器支持的扩展名必须一致；不能统计支持 jpg，但读取只找 png。
4. **并发与竞态**：禁止依赖 `existsSync` 后再假设文件仍存在；读写文件必须 `try/catch` 兜底。
5. **HTTP 语义**：用户输入错误返回 400；缺资源返回 404；真实服务端异常才返回 500。
6. **资源清理**：临时 session、预览缓存、批量 ZIP、定时器必须可清理；后台 timer 不得阻止测试进程退出。
7. **安全输出**：错误信息不得暴露本机绝对路径、密钥、用户隐私文件名或完整堆栈。
8. **前端状态**：上传、保存、删除、阅读页必须处理 loading、失败、空列表、重复点击和路由参数错误。

### 9.5 修复完成验收

修复 bug 或安全问题后必须执行：

```bash
bun test
bun lint
git status --short
ls tmp/                    # 确认无测试残留
ls storage-test-* 2>/dev/null && echo "ERROR: test storage left"  # 必须无输出
```

如果 `bun lint` 因环境问题无法执行，必须说明失败原因和已执行的替代检查。安全相关修复必须额外执行 9.2 的 Git 安全门禁命令。

最终报告必须包含：

- 修改了哪些文件
- 发现并修复了什么风险
- 执行了哪些验证命令
- 是否仍有无法验证的残余风险

### 9.6 测试配置要点

配置文件中 `STORAGE_DIR`、`TMP_DIR` 等导出是惰性函数 `() => string`，而非普通常量。这意味着：

- 测试可以在 `import` 被测模块**之前**设置 `process.env.IMAGE_CONFUSION_*` 来覆盖路径
- 不要用静态 `import` 导入 `config.ts` 再设 env var——静态 `import` 会被提升并提前执行
- 使用 `beforeAll` + `await import()` 模式来确保 env var 生效
- 修改 `config.ts` 中导出变量的类型时，必须同步更新所有调用处的 `()` 调用
- production 代码中也要使用 `()` 调用（`STORAGE_DIR()` 而不是 `STORAGE_DIR`）
