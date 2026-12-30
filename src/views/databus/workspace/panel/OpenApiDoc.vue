<!--
  开放接口文档（工作台「开放应用 → 接口文档」）。
  参照主流 API 文档的写法：左侧目录 + 右侧"基本信息 / 每个接口一节"，
  每节给「签名行 + 所需 scope + 请求字段 + 响应字段 + 示例 + 注意事项」。
  契约以 DatabusOpenController / DatabusOpenApiServiceImpl / DatabusOpenAuthFilter 为准，
  改后端时这里要同步改，否则文档会骗人。
-->
<template>
  <div class="api-doc">
    <nav class="api-doc__toc">
      <p class="api-doc__toc-title">目录</p>
      <a
        v-for="item in toc"
        :key="item.id"
        class="api-doc__toc-link"
        :class="{ 'is-active': item.id === activeId }"
        @click.prevent="goTo(item.id)"
      >
        {{ item.label }}
      </a>
    </nav>

    <article class="api-doc__body">
      <!-- ---------------- 基本信息 ---------------- -->
      <section :id="ANCHOR_PREFIX + 'base'" class="doc__section">
        <h2 class="doc__h2">基本信息</h2>

        <h3 class="doc__h3">三步接入</h3>
        <ol class="doc__list">
          <li>在「应用」新增开放应用，勾选调用范围（upload / run / query / download）。</li>
          <li>在「密钥」签发令牌，复制只显示一次的 <code>dbk_&lt;keyId&gt;_&lt;secret&gt;</code>。</li>
          <li>令牌只放请求头，不要写进 URL 或日志。</li>
        </ol>

        <h3 class="doc__h3">Base URL</h3>
        <div class="doc__sig">
          <span class="doc__sig-path db-mono">{{ apiBase }}</span>
          <el-button size="small" text type="primary" @click="copy(apiBase, '地址已复制')">
            复制
          </el-button>
        </div>
        <p class="doc__p">
          外部系统直连后端时，将前缀换为后端地址（如 <code>http://10.0.0.8:8080</code>），
          完整地址为 <code>&lt;Base URL&gt;/databus/open/...</code>。
        </p>

        <h3 class="doc__h3">鉴权</h3>
        <p class="doc__p">
          均使用 API Key 鉴权，无需平台登录态：
        </p>
        <div class="doc__code-block">
          <div class="doc__code-head">
            <span>Authorization</span>
            <el-button size="small" text type="primary" @click="copy(authSample, '已复制')">
              复制
            </el-button>
          </div>
          <pre class="doc__code"><code>{{ authSample }}</code></pre>
        </div>
        <ul class="doc__list">
          <li>
            令牌 <code>dbk_&lt;keyId&gt;_&lt;secret&gt;</code> 明文只返回一次，
            库内仅存 secret 的 SHA-256。
          </li>
          <li>停用、过期或 secret 不匹配均返回 401。</li>
          <li>
            <code>HMAC</code> 模式需加 <code>X-Timestamp</code>、<code>X-Nonce</code>、<code>X-Signature</code>：
            签名串 <code>timestamp\nnonce\n METHOD\n path\n bodySha256</code>，算法 HmacSHA256，
            密钥为 secret 的 SHA-256 十六进制串；时间窗 5 分钟，nonce 不可复用。
          </li>
        </ul>

        <h3 class="doc__h3">统一响应</h3>
        <p class="doc__p">
          统一返回 <code>{ code, msg, data }</code>：<code>code</code> 为 <code>200</code> 表示成功；
          失败时 HTTP 状态码与 <code>code</code> 一致、<code>data</code> 为 null。
        </p>
        <div class="doc__code-block">
          <pre class="doc__code"><code>{{ envelopeSample }}</code></pre>
        </div>
        <p class="doc__p">
          每次调用（含鉴权失败）都会记审计，<code>X-Request-Id</code> 可直接在「调用审计」中查询。
        </p>

        <h3 class="doc__h3">错误码</h3>
        <table class="doc__table">
          <thead>
            <tr>
              <th style="width: 88px">HTTP</th>
              <th style="width: 200px">典型 msg</th>
              <th>含义与处理</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in ERROR_ROWS" :key="row.status + row.msg">
              <td><code>{{ row.status }}</code></td>
              <td>{{ row.msg }}</td>
              <td>{{ row.desc }}</td>
            </tr>
          </tbody>
        </table>

        <h3 class="doc__h3">限流、幂等与审计</h3>
        <ul class="doc__list">
          <li>按密钥限流，上限取应用「每分钟上限」（默认 60），超出返回 429。</li>
          <li>
            执行接口支持 <code>idempotencyKey</code>：同应用同键 24 小时内只执行一次，
            重复提交返回首次结果（首次未完成时为 <code>RUNNING</code>）。
          </li>
          <li>异步任务与幂等结果仅保留 24 小时，过期返回 404。</li>
          <li>「允许链路」为空表示不限；填写后仅允许访问这些链路的数据，越权返回 403。</li>
        </ul>
      </section>

      <!-- ---------------- 接口小节 ---------------- -->
      <section v-for="api in endpoints" :id="ANCHOR_PREFIX + api.id" :key="api.id" class="doc__section">
        <h2 class="doc__h2">{{ api.title }}</h2>

        <div class="doc__sig">
          <span class="doc__sig-method">{{ api.method }}</span>
          <span class="doc__sig-path db-mono">{{ api.path }}</span>
          <el-button
            size="small"
            text
            type="primary"
            @click="copy(`${api.method} ${apiBase}${api.path}`, '已复制')"
          >
            复制
          </el-button>
        </div>
        <p class="doc__p">{{ api.summary }}</p>
        <p class="doc__p doc__p--dim">
          所需 scope：<code>{{ api.scope }}</code>
          <template v-if="api.contentType">
            ；Content-Type：<code>{{ api.contentType }}</code>
          </template>
        </p>

        <template v-for="group in api.params" :key="group.label">
          <h3 class="doc__h3">{{ group.label }}</h3>
          <ul class="doc__fields">
            <li v-for="field in group.items" :key="field.name" class="doc__field">
              <div class="doc__field-head">
                <code class="doc__field-name">{{ field.name }}</code>
                <span class="doc__field-type">{{ field.type }}</span>
                <span v-if="field.required" class="doc__field-required">必填</span>
              </div>
              <p class="doc__field-desc">{{ field.desc }}</p>
            </li>
          </ul>
        </template>

        <h3 class="doc__h3">响应字段（data）</h3>
        <ul class="doc__fields">
          <li v-for="field in api.response" :key="field.name" class="doc__field">
            <div class="doc__field-head">
              <code class="doc__field-name">{{ field.name }}</code>
              <span class="doc__field-type">{{ field.type }}</span>
            </div>
            <p class="doc__field-desc">{{ field.desc }}</p>
          </li>
        </ul>

        <h3 class="doc__h3">示例</h3>
        <div v-for="example in api.examples" :key="example.title" class="doc__code-block">
          <div class="doc__code-head">
            <span>{{ example.title }}</span>
            <el-button size="small" text type="primary" @click="copy(example.code, '示例已复制')">
              复制
            </el-button>
          </div>
          <pre class="doc__code"><code>{{ example.code }}</code></pre>
        </div>

        <template v-if="api.notes?.length">
          <h3 class="doc__h3">注意</h3>
          <ul class="doc__list">
            <li v-for="note in api.notes" :key="note">{{ note }}</li>
          </ul>
        </template>
      </section>
    </article>
  </div>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue';
  import { ElMessage } from 'element-plus';

  defineOptions({ name: 'OpenApiDoc' });

  const ANCHOR_PREFIX = 'databus-api-';

  const apiBase = computed(() => `${window.location.origin}${import.meta.env.VITE_APP_BASE_API ?? ''}`);

  const authSample = 'Authorization: Bearer dbk_<keyId>_<secret>';

  const envelopeSample = `// 成功
{ "code": 200, "msg": "操作成功", "data": { ... } }

// 失败（HTTP 状态码同为 401）
{ "code": 401, "msg": "密钥校验失败", "data": null }`;

  const ERROR_ROWS = [
    { status: 400, msg: 'chainCode 不能为空', desc: '请求体非合法 JSON 或缺少必填字段' },
    { status: 401, msg: '密钥不存在或已停用', desc: '令牌缺失/格式错误/secret 不匹配，或密钥/应用已停用、过期' },
    { status: 403, msg: '缺少授权范围：run', desc: 'scope 不含所需范围，或来源 IP 不在白名单' },
    { status: 403, msg: '应用未被授权执行该链路', desc: 'chainCode 不在应用「允许链路」内' },
    { status: 404, msg: '链路不存在', desc: '目标不存在或已过期（chainCode 写错同理）' },
    { status: 429, msg: '请求过于频繁，请稍后再试', desc: '超过应用「每分钟上限」，按秒退避重试' },
    { status: 500, msg: '服务内部错误', desc: '服务端异常，带 X-Request-Id 排查' }
  ];

  interface DocField {
    name: string;
    type: string;
    required?: boolean;
    desc: string;
  }

  interface DocGroup {
    label: string;
    items: DocField[];
  }

  interface DocExample {
    title: string;
    code: string;
  }

  interface DocEndpoint {
    id: string;
    title: string;
    method: string;
    path: string;
    scope: string;
    contentType?: string;
    summary: string;
    params: DocGroup[];
    response: DocField[];
    examples: DocExample[];
    notes?: string[];
  }

  /** 执行类接口共用的响应字段（execute / executions/{id} / tasks/{taskId} 同构） */
  const EXECUTE_RESPONSE: DocField[] = [
    { name: 'taskId', type: 'string', desc: '异步任务 id，仅异步执行返回。' },
    { name: 'executionId', type: 'long', desc: '执行记录 id，异步任务完成后才有值。' },
    { name: 'chainCode', type: 'string', desc: '本次执行的链路编码。' },
    {
      name: 'status',
      type: 'string',
      desc: 'RUNNING / SUCCESS / FAILED。'
    },
    {
      name: 'success',
      type: 'boolean',
      desc: 'status 为 SUCCESS / FAILED 时对应 true / false；RUNNING 时为空。'
    },
    { name: 'output', type: 'object', desc: '链路执行完的上下文数据树（JSON），结构由链路决定。' },
    {
      name: 'files',
      type: 'array',
      desc: '关联文件元数据（不含字节）。'
    },
    { name: 'error', type: 'string', desc: '失败原因，成功时为 null。' },
    { name: 'costTime', type: 'long', desc: '执行耗时（毫秒）。' }
  ];

  const endpoints = computed<DocEndpoint[]>(() => {
    const base = apiBase.value;
    const auth = '-H "Authorization: Bearer $DBK_TOKEN"';
    return [
      {
        id: 'upload',
        title: '上传文件',
        method: 'POST',
        path: '/databus/open/files',
        scope: 'upload',
        contentType: 'multipart/form-data',
        summary: '上传文件并拿到 fileId；执行时用 {"$file":"<fileId>"} 引用。',
        params: [
          {
            label: '请求字段',
            items: [
              {
                name: 'file',
                type: 'binary',
                required: true,
                desc: '文件本体，表单字段名固定为 file，单次仅一个文件。'
              }
            ]
          }
        ],
        response: [
          { name: 'fileId', type: 'long', desc: '文件 id。' },
          { name: 'fileName', type: 'string', desc: '原始文件名。' },
          { name: 'mimeType', type: 'string', desc: 'MIME 类型。' },
          { name: 'fileSize', type: 'long', desc: '字节数。' },
          { name: 'sha256', type: 'string', desc: '内容 SHA-256，可用于校验一致性。' },
          {
            name: 'descriptor',
            type: 'object',
            desc: '入参描述符，如 {"$file":"123"}，可直接放入执行入参。'
          },
          { name: 'downloadUrl', type: 'string', desc: '下载地址；文件被引用过才可下载。' }
        ],
        examples: [
          {
            title: 'curl',
            code: `curl -X POST "${base}/databus/open/files" \\\n  ${auth} \\\n  -F "file=@orders.xlsx"`
          },
          {
            title: '响应',
            code: `{
  "code": 200,
  "msg": "操作成功",
  "data": {
    "fileId": 1764000000000000101,
    "fileName": "orders.xlsx",
    "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "fileSize": 20480,
    "sha256": "9f2c...",
    "descriptor": { "$file": "1764000000000000101" },
    "downloadUrl": "/databus/open/files/1764000000000000101/content"
  }
}`
          }
        ],
        notes: [
          '单文件上限 50MB，超出直接断开连接。',
          '文件被执行引用后才可下载（仅上传返回 404）；重复使用记下 fileId 即可。'
        ]
      },
      {
        id: 'execute',
        title: '执行链路',
        method: 'POST',
        path: '/databus/open/executions',
        scope: 'run',
        contentType: 'application/json',
        summary:
          '触发一条已发布链路。默认同步返回结果；sync=false 立即返回 taskId 供轮询。',
        params: [
          {
            label: '请求体字段',
            items: [
              {
                name: 'chainCode',
                type: 'string',
                required: true,
                desc: '已发布链路编码；未发布、已下线或不在「允许链路」内返回 403。'
              },
              {
                name: 'input',
                type: 'object',
                desc: '执行上下文根。文件用 {"$file":"<fileId>"} 引用，链路内解析为文件流。'
              },
              {
                name: 'sync',
                type: 'boolean',
                desc: '默认 true 同步返回结果；false 异步执行，立即返回 RUNNING 与 taskId。'
              },
              {
                name: 'idempotencyKey',
                type: 'string',
                desc: '幂等键；同应用同键 24 小时内只执行一次，重复提交返回首次结果。'
              }
            ]
          }
        ],
        response: EXECUTE_RESPONSE,
        examples: [
          {
            title: 'curl · 同步执行',
            code: `curl -X POST "${base}/databus/open/executions" \\\n  ${auth} \\\n  -H "Content-Type: application/json" \\\n  -d '{
    "chainCode": "order-clean",
    "sync": true,
    "idempotencyKey": "erp-2026-12-13-0001",
    "input": { "file": { "$file": "1764000000000000101" } }
  }'`
          },
          {
            title: 'curl · 异步执行',
            code: `curl -X POST "${base}/databus/open/executions" \\\n  ${auth} \\\n  -H "Content-Type: application/json" \\\n  -d '{ "chainCode": "order-clean", "sync": false, "input": { "bizDate": "2026-12-13" } }'`
          },
          {
            title: '响应',
            code: `{
  "code": 200,
  "msg": "操作成功",
  "data": {
    "taskId": null,
    "executionId": 1764000000000000201,
    "chainCode": "order-clean",
    "status": "SUCCESS",
    "success": true,
    "output": { "rows": 1280, "cleaned": 1273 },
    "files": [
      {
        "fileId": 1764000000000000102,
        "fileName": "orders-cleaned.xlsx",
        "mimeType": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "fileSize": 21504,
        "sha256": "1a7e...",
        "direction": "OUTPUT",
        "downloadUrl": "/databus/open/files/1764000000000000102/content"
      }
    ],
    "error": null,
    "costTime": 1840
  }
}`
          },
          {
            title: 'Python · 上传 + 异步执行 + 轮询',
            code: `import time
import requests

BASE = "${base}"
TOKEN = "dbk_<keyId>_<secret>"
HEAD = {"Authorization": f"Bearer {TOKEN}"}

with open("orders.xlsx", "rb") as f:
    up = requests.post(f"{BASE}/databus/open/files", headers=HEAD,
                       files={"file": ("orders.xlsx", f)}).json()["data"]

body = {
    "chainCode": "order-clean",
    "sync": False,
    "idempotencyKey": "erp-2026-12-13-0001",
    "input": {"file": up["descriptor"]},
}
task = requests.post(f"{BASE}/databus/open/executions", headers=HEAD, json=body).json()["data"]

while True:
    result = requests.get(f"{BASE}/databus/open/tasks/{task['taskId']}", headers=HEAD).json()["data"]
    if result["status"] != "RUNNING":
        break
    time.sleep(2)

print(result["status"], result["output"])`
          }
        ],
        notes: [
          '长链路建议 sync=false 轮询，避免长时间占用连接。',
          'input 中除文件外的键会原样成为上下文变量，用 ${键名} 读取。'
        ]
      },
      {
        id: 'execution',
        title: '查询执行记录',
        method: 'GET',
        path: '/databus/open/executions/{id}',
        scope: 'query',
        summary: '按 id 查询执行结果与产出文件。',
        params: [
          {
            label: '路径参数',
            items: [
              {
                name: 'id',
                type: 'long',
                required: true,
                desc: '执行记录 id（executionId）。'
              }
            ]
          }
        ],
        response: EXECUTE_RESPONSE,
        examples: [
          {
            title: 'curl',
            code: `curl ${auth} \\\n  "${base}/databus/open/executions/1764000000000000201"`
          }
        ],
        notes: [
          '只返回执行快照，不含 taskId；异步任务请查任务接口。',
          '链路不在「允许链路」内返回 403，不存在返回 404。'
        ]
      },
      {
        id: 'task',
        title: '查询异步任务',
        method: 'GET',
        path: '/databus/open/tasks/{taskId}',
        scope: 'query',
        summary: '轮询异步任务状态，SUCCESS / FAILED 即结束。',
        params: [
          {
            label: '路径参数',
            items: [
              {
                name: 'taskId',
                type: 'string',
                required: true,
                desc: '异步任务 id（32 位无连字符）。'
              }
            ]
          }
        ],
        response: EXECUTE_RESPONSE,
        examples: [
          {
            title: 'curl',
            code: `curl ${auth} \\\n  "${base}/databus/open/tasks/<taskId>"`
          }
        ],
        notes: [
          '建议 1~2 秒轮询一次；结果缓存 24 小时。',
          '超期或 taskId 错误返回 404；任务完成后 executionId 才有值。'
        ]
      },
      {
        id: 'download',
        title: '下载文件',
        method: 'GET',
        path: '/databus/open/files/{id}/content',
        scope: 'download',
        summary: '下载上传件或产出文件字节流。',
        params: [
          {
            label: '路径参数',
            items: [
              {
                name: 'id',
                type: 'long',
                required: true,
                desc: '文件 id（fileId）。'
              }
            ]
          }
        ],
        response: [
          { name: '（响应体）', type: 'binary', desc: '文件字节流；Content-Type 取文件 MIME，非法时用 application/octet-stream。' },
          { name: 'Content-Disposition', type: 'header', desc: '附件文件名，可按它落盘。' }
        ],
        examples: [
          {
            title: 'curl',
            code: `curl ${auth} \\\n  -o result.xlsx \\\n  "${base}/databus/open/files/<fileId>/content"`
          }
        ],
        notes: [
          '文件须被某次执行引用过才可下载。',
          '所属执行的链路不在「允许链路」内返回 403。'
        ]
      }
    ];
  });

  const toc = [
    { id: 'base', label: '基本信息' },
    { id: 'upload', label: '上传文件' },
    { id: 'execute', label: '执行链路' },
    { id: 'execution', label: '查询执行记录' },
    { id: 'task', label: '查询异步任务' },
    { id: 'download', label: '下载文件' }
  ];

  const activeId = ref('base');

  function goTo(id: string) {
    activeId.value = id;
    const el = document.getElementById(ANCHOR_PREFIX + id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function copy(text: string, tip = '已复制') {
    try {
      await navigator.clipboard.writeText(text);
      ElMessage.success(tip);
    } catch {
      ElMessage.warning('复制失败，请手动复制');
    }
  }
</script>

<style scoped lang="scss">
  .api-doc {
    display: flex;
    gap: 28px;
    align-items: flex-start;
  }

  .api-doc__toc {
    position: sticky;
    top: 0;
    flex-shrink: 0;
    width: 150px;
    padding-top: 2px;
  }

  .api-doc__toc-title {
    margin: 0 0 8px;
    font-size: 11px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--el-text-color-placeholder);
  }

  .api-doc__toc-link {
    display: block;
    padding: 5px 0 5px 10px;
    border-left: 2px solid transparent;
    font-size: 12px;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    cursor: pointer;

    &:hover {
      color: var(--el-color-primary);
    }

    &.is-active {
      border-left-color: var(--el-color-primary);
      color: var(--el-color-primary);
      font-weight: 600;
    }
  }

  .api-doc__body {
    flex: 1;
    min-width: 0;
    max-width: 860px;
  }

  .doc__section + .doc__section {
    margin-top: 32px;
    padding-top: 24px;
    border-top: 1px solid var(--el-border-color-lighter);
  }

  .doc__h2 {
    margin: 0 0 12px;
    font-size: 16px;
    font-weight: 600;
    color: var(--db-ink, #1c1c1e);
  }

  .doc__h3 {
    margin: 20px 0 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--db-ink, #1c1c1e);
  }

  .doc__p {
    margin: 0 0 8px;
    font-size: 13px;
    line-height: 1.75;
    color: var(--el-text-color-regular);
  }

  .doc__p--dim {
    color: var(--el-text-color-secondary);
    font-size: 12px;
  }

  .doc__sig {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 12px;
    border-radius: 8px;
    background: var(--el-fill-color-light);
  }

  .doc__sig-method {
    flex-shrink: 0;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--el-color-primary);
    color: #fff;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .doc__sig-path {
    flex: 1;
    min-width: 0;
    font-size: 12px;
    word-break: break-all;
  }

  .doc__code-block {
    margin: 8px 0 12px;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: 8px;
    overflow: hidden;
  }

  .doc__code-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 2px 6px 2px 12px;
    background: var(--el-fill-color-light);
    font-size: 12px;
    color: var(--el-text-color-secondary);
  }

  .doc__code {
    margin: 0;
    padding: 10px 12px;
    background: var(--el-bg-color);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    line-height: 1.65;
    white-space: pre-wrap;
    word-break: break-word;
  }

  .doc__fields {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .doc__field {
    padding: 8px 0;
    border-bottom: 1px dashed var(--el-border-color-lighter);

    &:last-child {
      border-bottom: none;
    }
  }

  .doc__field-head {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .doc__field-name {
    font-size: 12px;
    font-weight: 600;
    color: var(--el-color-primary);
  }

  .doc__field-type {
    font-size: 11px;
    color: var(--el-text-color-placeholder);
  }

  .doc__field-required {
    padding: 0 4px;
    border-radius: 3px;
    background: var(--el-color-danger-light-9);
    color: var(--el-color-danger);
    font-size: 10px;
    line-height: 16px;
  }

  .doc__field-desc {
    margin: 3px 0 0;
    font-size: 12px;
    line-height: 1.7;
    color: var(--el-text-color-regular);
  }

  .doc__list {
    margin: 0;
    padding-left: 18px;
    font-size: 12px;
    line-height: 1.8;
    color: var(--el-text-color-regular);
  }

  .doc__table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;

    th,
    td {
      padding: 7px 8px;
      border-bottom: 1px solid var(--el-border-color-lighter);
      text-align: left;
      vertical-align: top;
    }

    th {
      font-weight: 600;
      color: var(--el-text-color-secondary);
      background: var(--el-fill-color-light);
    }

    td {
      color: var(--el-text-color-regular);
      line-height: 1.7;
    }
  }

  .doc__p code,
  .doc__list code,
  .doc__field-desc code {
    padding: 0 4px;
    border-radius: 3px;
    background: var(--el-fill-color-light);
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 11.5px;
  }

  @media (max-width: 1100px) {
    .api-doc__toc {
      display: none;
    }
  }
</style>
