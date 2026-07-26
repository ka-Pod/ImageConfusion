# API 文档

## GET /

返回前端页面（图片上传/混淆/解混淆界面）

---

## POST /api/encrypt

上传原始图片，返回混淆后图片。

**请求：** `multipart/form-data`

| 字段 | 类型 | 说明 |
|---|---|---|
| image | file | 原始图片（JPEG/PNG/WebP） |

**响应：** `image/jpeg`（混淆后的图片）

---

## POST /api/decrypt

上传混淆图片，返回解混淆后图片。

**请求：** `multipart/form-data`

| 字段 | 类型 | 说明 |
|---|---|---|
| image | file | 混淆图片 |

**响应：** `image/jpeg`（还原后的图片）

---

## POST /api/batch/encrypt

上传多个图片，返回混淆后图片的 ZIP 下载标识。

**请求：** `multipart/form-data`

| 字段 | 类型 | 说明 |
|---|---|---|
| `image[]` | file[] | 多个原始图片，保持表单顺序（JPEG/PNG/WebP），单张 ≤ 50MB，单批 ≤ 100 张 |

**响应：** `200 application/json`
```json
{
  "zipId": "uuid-string",
  "items": [
    { "originalName": "photo1.jpg", "processedName": "encrypt_photo1.jpg" },
    { "originalName": "photo2.jpg", "processedName": "encrypt_photo2.jpg", "error": "解析失败" }
  ]
}
```

**注意：** 图片顺序与上传时 FormData 中 `image[]` 的顺序一致。

---

## POST /api/batch/decrypt

上传多个混淆图，处理后返回可预览的 ID 列表。

**请求：** `multipart/form-data`

| 字段 | 类型 | 说明 |
|---|---|---|
| `image[]` | file[] | 多个混淆图片 |

**响应：** `200 application/json`
```json
{
  "sessionId": "session-uuid",
  "items": [
    { "id": "img-uuid-1", "originalName": "photo1.jpg", "processedName": "decrypt_photo1.jpg" },
    { "id": "img-uuid-2", "originalName": "photo2.jpg", "processedName": "decrypt_photo2.jpg", "error": "无法解析图片" }
  ]
}
```

---

## GET /api/batch/image/:id

获取单张处理后的图片（用于 decrypt 后逐图预览）。

**响应：** `200 image/jpeg`
**错误：** `404 { "error": "图片已过期或不存在" }`

---

## POST /api/batch/download

打包指定处理后的图片为 ZIP。

**请求（decrypt 模式）：** `application/json`
```json
{ "sessionId": "session-uuid", "ids": ["img-uuid-1", "img-uuid-2"] }
```

**请求（encrypt 模式）：** `POST /api/batch/download?zipId=uuid-string`

> **注意：** 必须使用 POST 方法。前端 fetch 默认 GET 会导致 404。

**响应：** `200 application/zip`
- 文件名：`encrypt_results.zip` 或 `decrypt_results.zip`
- ZIP 内文件按原始上传顺序排列，文件名带 `encrypt_` / `decrypt_` 前缀
- ZIP 下载后不删除临时文件（可重复下载），TTL 30 分钟到期自动清理

---

## POST /api/batch/decrypt-zip

上传 encrypt_results.zip，服务端解压后逐张解密，返回可预览的 ID 列表。

**请求：** `multipart/form-data`

| 字段 | 类型 | 说明 |
|---|---|---|
| `zip` | file | encrypt_results.zip，单次 ≤ 200MB |

**响应：** `200 application/json`
```json
{
  "sessionId": "session-uuid",
  "items": [
    { "id": "img-uuid-1", "originalName": "photo1.jpg", "processedName": "decrypt_photo1.jpg" },
    { "id": "img-uuid-2", "originalName": "photo2.jpg", "processedName": "decrypt_photo2.jpg", "error": "无法解析图片" }
  ]
}
```

**内部流程：** 接收 ZIP buffer → unzipper 流式解压 → 过滤非图片文件 → 逐张 decrypt → 存入 session temp → 返回 items

---

---

## 画廊 API

## POST /api/gallery/create

上传加密 ZIP 创建或导入漫画。Gallery 只接收 ZIP，不再接收单张/多张图片。

**请求：** `multipart/form-data`

| 字段 | 类型 | 必填 | 说明 |
|------|------|------|------|
| zip | file | 是 | 加密漫画 ZIP（单次 ≤ 200MB） |
| name | string | 条件必填 | ZIP 不含 `metadata.json` 时必填 |
| author | string | 否 | 作者 |
| source | string | 否 | 图源 |

**处理逻辑：**

- ZIP 含 `metadata.json` → 直接导入，使用已有元数据
- ZIP 不含 `metadata.json` → 视为 batch 加密结果，按表单 `name` 补写 `metadata.json` 后保存
- 导入流程**不会**对 ZIP 内图片再次混淆

**响应：** `200 application/json`
```json
{ "id": "uuid", "name": "海贼王 第1话", "totalPages": 32 }
```

**错误响应：**

| 状态码 | 错误说明 |
|---|---|
| 400 | 未上传 ZIP / ZIP 不含 metadata 且未填 name / ZIP 内无图片 / ZIP 损坏 / metadata 解析失败 |
| 500 | 保存失败 |

---

## DELETE /api/gallery/:id

删除指定漫画及其 storage 目录（物理删除，不可恢复）。

**响应：** `200 application/json`
```json
{ "ok": true }
```

**错误：** `404 { "error": "漫画不存在" }`

---

## POST /api/gallery/save-from-batch

将批量加密结果保存为漫画（从 /confuse 页面触发）。

**请求：** `application/json`
```json
{ "zipBuffer": "base64-encoded-zip", "name": "...", "author": "...", "source": "..." }
```

**响应：** `200 application/json`
```json
{ "id": "uuid", "name": "..." }
```

---

## GET /api/gallery/list

返回 storage/ 中所有漫画列表。

**响应：** `200 application/json`
```json
[
  {
    "id": "uuid",
    "name": "海贼王 第1话",
    "author": "尾田荣一郎",
    "source": "腾讯动漫",
    "createdAt": "2026-07-10T12:00:00Z",
    "coverIndex": 0,
    "totalPages": 32,
    "coverBase64": "/9j/4AAQ..."  // 已解密的封面 JPEG base64
  }
]
```

---

## GET /api/gallery/:id

返回单部漫画详情。

**响应：** `200 application/json`
```json
{
  "id": "uuid",
  "name": "海贼王 第1话",
  "author": "尾田荣一郎",
  "source": "腾讯动漫",
  "createdAt": "2026-07-10T12:00:00Z",
  "coverIndex": 0,
  "totalPages": 32,
  "coverBase64": "/9j/4AAQ..."
}
```

- `coverBase64`：已解密的封面 JPEG base64 缩略图

---

## GET /api/gallery/:id/page/:n

按需解密并返回漫画第 n 页（从 0 开始计数）。

### 请求流程

1. 先查 `tmp/previews/:id/` 磁盘缓存——命中直接返回
2. 缓存未命中→从 `encrypted.zip` 中读取加密页→解密为 JPEG→**立即返回给用户**
3. 后台悄悄尝试将结果写入磁盘缓存，失败不影响本次响应（下次再解密一次）
4. 后台预取相邻页（最多同时 2 个并发，不阻塞当前请求）

### 并发处理

同一页同时被多次请求（如多人同时打开同一本漫画），只会实际解密一次，其余请求等待同一份结果。超出 2 个的预取请求自动排队，不堆积。

### 错误处理

- 解密失败→返回 `404`，**不写入缓存**
- 缓存写入失败→只会记一条 WARN 日志，用户不受影响

### 路径参数

- `id`：漫画 ID
- `n`：页码，从 0 开始

### 响应

- `200`：返回 JPEG 图片
- `400`：页码无效
- `404`：漫画或页面不存在

---

## POST /api/gallery/:id/decrypt

> **已废弃，ReaderPage 不再使用。** 新阅读器直接通过 `GET /api/gallery/:id/page/:n` 按需加载单页。

解密指定漫画的全部页面。

**响应：** `200 application/json`
```json
{ "sessionId": "session-uuid", "totalPages": 32 }
```

解密后的图片存入 `tmp/gallery-{sessionId}/` 目录。

---

## GET /api/gallery/decrypt/:sessionId/page/:n

> **已废弃。** 新阅读器使用 `GET /api/gallery/:id/page/:n`。

获取指定页的解密图片。

| 参数 | 说明 |
|------|------|
| sessionId | 解密会话 ID |
| n | 页码（从 0 开始） |

**响应：** `200 image/jpeg`

---

## POST /api/gallery/cleanup

清理解密会话临时文件。

**请求：** `application/json`
```json
{ "sessionId": "session-uuid" }
```

**响应：** `200 { "ok": true }`

---

## POST /api/batch/cleanup

通知服务端清理当前 session 的临时文件（用户重新选文件夹时前端自动调用）。

**请求：** `application/json`
```json
{ "sessionId": "session-uuid" }
```

**响应：** `200 { "ok": true }`
