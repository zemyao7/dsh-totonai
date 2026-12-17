import { ApiError, NetError, apiJson } from './api.js'
import { proxyState } from './proxy.js'
import type { TokenStore } from './token.js'

/** 面板 HTTP 路由:挂在 dsh 的 webServer 上,同源请求,先过 dsh 自己的登录 */
export const PANEL_PATH = '/api-totonai/panel'

const TIER_NAMES: Record<string, string> = { entry: 'Go', pro: 'Plus', ultimate: 'Pro Max' }
const LINE_NAMES: Record<string, string> = { eco: '省钱线路', full: '火力全开' }

export interface PanelDeps {
  baseURL: string
  requestTimeoutMs: number
  tokenStore: TokenStore
  /** 面板登录/注册成功后写本机凭证并更新令牌管理器 */
  onCredentials(username: string, password: string): void | Promise<void>
  /** 面板退出登录:清本机凭据 */
  onLogout(): void | Promise<void>
}

type PanelResult = { ok: boolean; code?: string; msg?: string; [key: string]: unknown }

const fail = (msg: string, code = 'ERROR'): PanelResult => ({ ok: false, code, msg })

/** 面板动作入口:纯函数式,方便单元测试与 HTTP 层复用 */
export async function handlePanelAction(deps: PanelDeps, body: any): Promise<PanelResult> {
  const action = String(body?.action ?? '')
  try {
    switch (action) {
      case 'status':
        return await doStatus(deps)
      case 'login':
        return await doLogin(deps, body)
      case 'register':
        return await doRegister(deps, body)
      case 'quote':
        return await doQuote(deps)
      case 'claim':
        return await doClaim(deps, body)
      case 'setLine':
        return await doSetLine(deps, body)
      case 'logout':
        await deps.onLogout()
        return { ok: true, msg: '已退出登录' }
      default:
        return fail(`未知操作:${action || '(空)'}`, 'BAD_ACTION')
    }
  } catch (e) {
    if (e instanceof ApiError) {
      return fail(e.message, e.status === 401 ? 'AUTH' : 'API')
    }
    if (e instanceof NetError) {
      // 网络层失败单独成码,面板直接显示错误码与原因,并留一条主机侧日志
      console.warn('[totonai] 面板网络失败', { code: e.code, detail: e.detail, baseURL: deps.baseURL })
      return fail(e.message, 'NETWORK')
    }
    return fail(e instanceof Error ? e.message : String(e), 'ERROR')
  }
}

async function doStatus(deps: PanelDeps): Promise<PanelResult> {
  const proxy = proxyState()
  if (!deps.tokenStore.hasCredentials) {
    return { ok: true, loggedIn: false, baseURL: deps.baseURL, proxy: proxy.active ? proxy.url : '' }
  }
  const token = await deps.tokenStore.ensure()
  const info = await apiJson(deps.baseURL, '/api/user_info', { token, timeoutMs: deps.requestTimeoutMs })
  if (!info?.ok) {
    return { ok: true, loggedIn: false, baseURL: deps.baseURL, proxy: proxy.active ? proxy.url : '', msg: String(info?.msg ?? '未登录') }
  }
  const level = String(info.level ?? 'free')
  const expireTs = Number(info.expire_ts ?? 0)
  const am = info.allow_models
  const allowed: number = Array.isArray(am) ? am.length : am === '*' ? -1 : 0
  const active = level !== 'free' && (expireTs === 0 || expireTs > Math.floor(Date.now() / 1000))
  // 套餐周期额度、自然月统计与加油包余额分别展示；具体数值来自站点 /api/user_info
  const monthlyQuota = Number(info.token_quota ?? 0)
  const used = Number(info.used_token ?? 0)
  const monthlyUsed = Number(info.monthly_used ?? info.used_token_month ?? used)
  const quotaTotal = Number(info.quota_total ?? monthlyQuota)
  const remain = Number(info.quota_remaining ?? Math.max(0, quotaTotal - used))
  const bonusTotal = Number(info.bonus_token ?? 0)
  const bonusUsed = Number(info.bonus_used ?? 0)
  const bonus = Math.max(0, bonusTotal - bonusUsed)
  const bonusExpire = Number(info.bonus_expire_ts ?? 0)
  const bonusDays = bonus > 0 && bonusExpire > 0 ? Math.max(0, Math.ceil((bonusExpire - Date.now() / 1000) / 86400)) : 0
  const resetTs = Number(info.quota_reset_ts ?? 0)
  const resetDays = resetTs > 0 ? Math.max(0, Math.ceil((resetTs + 30 * 86400 - Date.now() / 1000) / 86400)) : 0
  return {
    ok: true,
    loggedIn: true,
    username: String(info.username ?? deps.tokenStore.currentUser),
    level,
    displayName: level === 'free' ? '未开通' : TIER_NAMES[level] ?? level,
    active,
    allowed,
    isFree: level === 'free',
    quota: {
      total: quotaTotal,
      monthly: monthlyQuota,
      used,
      monthlyUsed,
      remain,
      bonus,
      bonusDays,
      resetDays,
      overdrawn: Number(info.overflow_used ?? 0),
    },
    baseURL: deps.baseURL,
    proxy: proxy.active ? proxy.url : '',
    // 线路:账号级开关,网页侧边栏与第三方客户端共用同一份;ratio 用于面板把"贵价口径"讲清
    line: String(info.line ?? 'eco') === 'full' ? 'full' : 'eco',
    lineLabel: String(info.line_label ?? LINE_NAMES[String(info.line ?? 'eco')] ?? '省钱线路'),
    lineRatioGpt: Number(info.line_ratio_gpt ?? 0),
    lineRatioOther: Number(info.line_ratio_other ?? 0),
    qr: {
      wechat: `${deps.baseURL}/qrcode/wechat`,
      alipay: `${deps.baseURL}/qrcode/alipay`,
    },
  }
}

async function doLogin(deps: PanelDeps, body: any): Promise<PanelResult> {
  const username = String(body?.username ?? '').trim()
  const password = String(body?.password ?? '')
  if (!username || !password) return fail('账号和密码不能为空', 'BAD_INPUT')
  const data = await apiJson(deps.baseURL, '/login', {
    method: 'POST',
    body: { username, password },
    timeoutMs: deps.requestTimeoutMs,
  })
  if (!data?.ok || !data.token) return fail(String(data?.msg ?? '账号或密码错误'), 'AUTH')
  await deps.onCredentials(username, password)
  return { ok: true, msg: '登录成功', loggedIn: true, username }
}

async function doRegister(deps: PanelDeps, body: any): Promise<PanelResult> {
  const username = String(body?.username ?? '').trim()
  const password = String(body?.password ?? '')
  if (!username || !password) return fail('账号和密码不能为空', 'BAD_INPUT')
  const data = await apiJson(deps.baseURL, '/register', {
    method: 'POST',
    body: { username, password, device_id: String(body?.device_id ?? '') },
    timeoutMs: deps.requestTimeoutMs,
  })
  if (!data?.ok) return fail(String(data?.msg ?? '注册失败'), 'REGISTER')
  // 注册成功直接登录,省掉用户再输一遍
  return doLogin(deps, { username, password })
}

async function doQuote(deps: PanelDeps): Promise<PanelResult> {
  const cfg = await apiJson(deps.baseURL, '/api/package_config', { timeoutMs: deps.requestTimeoutMs })
  // 档位名称、价格、每月 token 额度全部来自站点实时配置,插件不写死
  const raw = (cfg?.packages ?? {}) as Record<string, any>
  const packages: Record<string, { display_name: string; month_price: number; year_price: number; token_quota: number }> = {}
  for (const [level, info] of Object.entries(raw)) {
    packages[level] = {
      display_name: String(info?.display_name ?? level),
      month_price: Number(info?.month_price ?? 0),
      year_price: Number(info?.year_price ?? 0),
      token_quota: Number(info?.token_quota ?? 0),
    }
  }
  // 加油包:只加额度,不加模型权限
  const rawTop = (cfg?.topups ?? {}) as Record<string, any>
  const topups: Record<string, { display_name: string; price: number; tokens: number }> = {}
  for (const [pack, info] of Object.entries(rawTop)) {
    topups[pack] = {
      display_name: String(info?.display_name ?? pack),
      price: Number(info?.price ?? 0),
      tokens: Number(info?.tokens ?? 0),
    }
  }
  // 站点可选下发 free_trial 额度:对象 { tokens, models } 或纯数字,两种都认
  const freeTrialRaw = cfg?.free_trial
  const freeTrial =
    typeof freeTrialRaw === 'number' ? freeTrialRaw : Number((freeTrialRaw as any)?.tokens ?? 0)
  // 各档位可调用的模型清单:站点返回 models 时直接用;没返回(旧版后台)就只带各档数量,面板退化为只显示个数
  const models: Record<string, string[]> = {}
  for (const [level, list] of Object.entries((cfg?.models ?? {}) as Record<string, unknown>)) {
    if (Array.isArray(list)) models[level] = list.map((id) => String(id)).filter(Boolean)
  }
  const tierModels: Record<string, number> = {}
  for (const [level, count] of Object.entries((cfg?.tier_models ?? {}) as Record<string, unknown>)) {
    tierModels[level] = Number(count ?? 0)
  }
  return {
    ok: true,
    packages,
    topups,
    models,
    tierModels,
    topupValidDays: Number(cfg?.topup_valid_days ?? 90),
    freeTrial,
  }
}

async function doClaim(deps: PanelDeps, body: any): Promise<PanelResult> {
  const level = String(body?.level ?? '')
  const period = String(body?.period ?? '')
  const amount = Number(body?.amount ?? 0)
  if (!level || !period || !(amount > 0)) return fail('订单参数不完整', 'BAD_INPUT')
  const token = await deps.tokenStore.ensure()
  const data = await apiJson(deps.baseURL, '/api/pay/manual_notify', {
    method: 'POST',
    token,
    body: {
      level,
      period,
      amount,
      pay_type: body?.pay_type === 'alipay' ? 'alipay' : 'wechat',
      out_trade_no: String(body?.out_trade_no ?? ''),
    },
    timeoutMs: deps.requestTimeoutMs,
  })
  return { ok: !!data?.ok, msg: String(data?.msg ?? ''), out_trade_no: String(body?.out_trade_no ?? '') }
}

/**
 * 火力全开开关:开关存账号上(/api/set_line),所以网页端、DSH、其他第三方客户端共用同一份设置。
 * 打开=走正价资源,额度按贵价口径扣;关掉=省钱线路,按现价计费。
 */
async function doSetLine(deps: PanelDeps, body: any): Promise<PanelResult> {
  const want = String(body?.line ?? '').toLowerCase() === 'full' ? 'full' : 'eco'
  const token = await deps.tokenStore.ensure()
  const data = await apiJson(deps.baseURL, '/api/set_line', {
    method: 'POST',
    token,
    body: { line: want },
    timeoutMs: deps.requestTimeoutMs,
  })
  if (!data?.ok) return fail(String(data?.msg ?? '切换线路失败'), 'LINE')
  const line = String(data.line ?? want) === 'full' ? 'full' : 'eco'
  return {
    ok: true,
    line,
    label: String(data.label ?? LINE_NAMES[line] ?? line),
    msg: String(data.msg ?? ''),
  }
}

/**
 * 把面板路由挂到 dsh webServer。服务不存在(纯 CLI 运行)时返回空清理函数。
 * 所有注册与处理都包在 try/catch:面板坏了不能影响 dsh 本身。
 */
export function registerPanel(ws: any, deps: PanelDeps): () => void {
  if (!ws || typeof ws.register !== 'function') return () => {}
  const disposers: Array<() => void> = []
  try {
    disposers.push(
      ws.register({
        kind: 'exact',
        path: PANEL_PATH,
        handler: async (req: any, res: any) => {
          try {
            if (!sameOrigin(req)) {
              console.warn('[totonai] 来源校验失败', originDetail(req))
              return writeJson(
                res,
                403,
                fail(`来源校验失败:${originDetail(req)}。若 DSH 是经反向代理/隧道访问的,请让代理保留原始 Host 并转发 X-Forwarded-Host;本机访问请升级到 0.1.17 修复 Chrome 省略回环端口的误判`, 'ORIGIN'),
              )
            }
            if (String(req?.method ?? '').toUpperCase() !== 'POST') {
              return writeJson(res, 405, fail('只接受 POST', 'METHOD'))
            }
            let body: any
            try {
              body = await readJson(req)
            } catch {
              return writeJson(res, 400, fail('请求格式错误', 'BAD_JSON'))
            }
            const out = await handlePanelAction(deps, body)
            writeJson(res, 200, out)
          } catch (e) {
            writeJson(res, 500, fail(e instanceof Error ? e.message : String(e), 'PANEL'))
          }
        },
      }),
    )
  } catch {
    // 注册失败(宿主版本差异)时面板不可用,但对话与模型能力不受影响
  }
  return () => {
    for (const dispose of disposers) {
      try {
        dispose()
      } catch {
        // 已释放则忽略
      }
    }
  }
}

/** 取 authority 的主机名:保留 IPv6 方括号,丢掉端口 */
function hostnameOf(authority: string): string {
  const lower = authority.toLowerCase()
  if (lower.startsWith('[')) {
    const end = lower.indexOf(']')
    return end > 0 ? lower.slice(0, end + 1) : lower
  }
  const colon = lower.indexOf(':')
  return colon >= 0 ? lower.slice(0, colon) : lower
}

/** 取 authority 的端口:没写端口返回空串 */
function portOf(authority: string): string {
  const lower = authority.toLowerCase()
  if (lower.startsWith('[')) {
    const end = lower.indexOf(']')
    const rest = end > 0 ? lower.slice(end + 1) : ''
    return rest.startsWith(':') ? rest.slice(1) : ''
  }
  const colon = lower.indexOf(':')
  return colon >= 0 ? lower.slice(colon + 1) : ''
}

function isLoopbackName(name: string): boolean {
  const n = name.toLowerCase()
  return n === '127.0.0.1' || n === 'localhost' || n === '[::1]'
}

/** 把请求里参与来源校验的头摘出来,403 时写进提示与日志,方便用户直接截图报障 */
export function originDetail(req: any): string {
  const headers = req?.headers ?? {}
  const origin = String(headers.origin ?? '(无)') || '(空)'
  const host = String(headers.host ?? '(无)') || '(空)'
  const xfh = String(headers['x-forwarded-host'] ?? '')
  return xfh ? `Origin=${origin} Host=${host} X-Forwarded-Host=${xfh}` : `Origin=${origin} Host=${host}`
}

/**
 * 只接受同源调用。规则对齐 DSH 核心 fence 与 dshmarket,不比宿主更严:
 * 1. 没有 Origin 放行:桌面端进程内代理会剥掉 origin/host(#648),非页面客户端也谈不上跨站;
 * 2. Origin 空值 / null / 不可解析一律拒:头存在却解析不了,不等于头不存在;
 * 3. sec-fetch-site: cross-site 一律拒;
 * 4. Origin 与 Host 完全一致放行;
 * 5. 反向代理把 Host 改写成上游地址时,Origin 与 X-Forwarded-Host 一致也放行;
 * 6. 回环地址上 Chrome 151+ 会省略 Origin 端口(DSH #1031),此时只比主机名;
 *    回环对回环还接受 localhost / 127.0.0.1 混用,但端口必须一致。
 */
function sameOrigin(req: any): boolean {
  const headers = req?.headers ?? {}
  if (String(headers['sec-fetch-site'] ?? '').toLowerCase() === 'cross-site') return false
  const rawOrigin = headers.origin
  if (rawOrigin === undefined || rawOrigin === null) return true
  const origin = String(rawOrigin)
  if (!origin || origin === 'null') return false
  let u: URL
  try {
    u = new URL(origin)
  } catch {
    return false
  }
  const host = String(headers.host ?? hostOf(req) ?? '')
  if (!host) return true
  if (u.host === host) return true
  const forwarded = String(headers['x-forwarded-host'] ?? '').toLowerCase()
  if (forwarded && u.host === forwarded) return true
  if (isLoopbackName(hostnameOf(host)) && isLoopbackName(u.hostname)) {
    if (u.port === '') return true
    return portOf(host) === u.port
  }
  return false
}

function hostOf(req: any): string {
  try {
    return String(req?.headers?.host ?? '')
  } catch {
    return ''
  }
}

async function readJson(req: any): Promise<any> {
  if (typeof req?.json === 'function') {
    const value = await req.json()
    return value ?? {}
  }
  if (req?.body && typeof req.body === 'object') return req.body
  const chunks: any[] = []
  for await (const chunk of req) chunks.push(chunk)
  const text = Buffer.concat(chunks.map((c: any) => (Buffer.isBuffer(c) ? c : Buffer.from(String(c))))).toString(
    'utf8',
  )
  return JSON.parse(text || '{}')
}

function writeJson(res: any, status: number, data: unknown): void {
  const text = JSON.stringify(data)
  try {
    if (typeof res?.writeHead === 'function') {
      res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(text)
      return
    }
    if (typeof res?.setHeader === 'function') {
      res.statusCode = status
      res.setHeader('content-type', 'application/json; charset=utf-8')
      res.setHeader('cache-control', 'no-store')
      res.end(text)
    }
  } catch {
    // 写响应失败不影响处理流程
  }
}
