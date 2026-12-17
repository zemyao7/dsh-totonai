/* global window, document, fetch, navigator */
// plugin/client: DSH 设置页 → ToTonAI 分区(登录/注册、会员状态、充值二维码、我已付款)
// 手写单文件 bundle,无构建链,由 dsh web 客户端的 ModuleLoader 注入。
// 硬约束:任何异常只 console.warn,界面挂掉也不能影响 dsh 设置页本身。
window.__ModuleLoader__.load({
  id: 'dsh-totonai',
  factory: (require) => {
    const module = { exports: {} }
    const React = require('react')
    const useState = React.useState
    const useEffect = React.useEffect
    const h = React.createElement

    const isZh = () => {
      const l = (document.documentElement.lang || navigator.language || 'zh').toLowerCase()
      return l.startsWith('zh')
    }
    const L = (zh, en) => (isZh() ? zh : en)

    // 设备标识:免费额度按"设备 + 出口 IP"双重校验,这里生成并复用本机 UUID
    function getDeviceId() {
      try {
        let d = localStorage.getItem('toton_device_id')
        if (!d) {
          d = 'dsh-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)
          localStorage.setItem('toton_device_id', d)
        }
        return d
      } catch (e) {
        return ''
      }
    }

    async function call(action, payload) {
      const r = await fetch('/api-totonai/panel', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(Object.assign({ action }, payload || {})),
      })
      const j = await r.json().catch(() => ({ ok: false, msg: '接口返回异常' }))
      return j && typeof j === 'object' ? j : { ok: false, msg: '接口返回异常' }
    }

    const C = {
      text: 'var(--dsw-alias-label-primary, inherit)',
      sub: 'var(--dsw-alias-label-secondary, #888)',
      faint: 'var(--dsw-alias-label-tertiary, #999)',
      border: 'var(--dsw-alias-border-l3, rgba(127,127,127,.25))',
      layer: 'var(--dsw-alias-bg-layer-1, transparent)',
      ok: 'var(--dsw-alias-state-success-primary, #1a7f37)',
      warn: 'var(--dsw-alias-state-warn-primary, #b7791f)',
      err: 'var(--dsw-alias-state-error-primary, #cf222e)',
    }
    const S = {
      wrap: { margin: '0 0 28px', maxWidth: 720 },
      h: { fontSize: 15, fontWeight: 600, margin: '0 0 4px', color: C.text },
      note: { fontSize: 12, color: C.sub, margin: '0 0 14px', lineHeight: 1.6 },
      card: { border: '1px solid ' + C.border, borderRadius: 10, background: C.layer, padding: '14px 16px', marginBottom: 12 },
      row: { display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
      label: { fontSize: 12, color: C.sub, marginBottom: 4, display: 'block' },
      input: { width: '100%', boxSizing: 'border-box', padding: '8px 10px', fontSize: 13, borderRadius: 8, border: '1px solid ' + C.border, background: 'transparent', color: C.text, outline: 'none' },
      btn: { padding: '8px 14px', fontSize: 13, borderRadius: 8, border: '1px solid ' + C.border, background: 'transparent', color: C.text, cursor: 'pointer' },
      btnPrimary: { padding: '8px 14px', fontSize: 13, borderRadius: 8, border: '1px solid ' + C.text, background: C.text, color: 'var(--dsw-alias-bg-base, #fff)', cursor: 'pointer' },
      qr: { display: 'block', width: 176, height: 176, margin: '12px auto', objectFit: 'contain', borderRadius: 8 },
      kv: { fontSize: 12, color: C.sub, lineHeight: 1.9 },
    }

    function tok(n) {
      const v = Number(n || 0)
      if (v >= 10000) return (v / 10000).toFixed(0) + ' 万'
      return String(v)
    }

    function Notice(props) {
      if (!props.text) return null
      const color = props.kind === 'error' ? C.err : props.kind === 'ok' ? C.ok : C.warn
      return h('div', { style: { fontSize: 12, lineHeight: 1.6, marginTop: 8, color: color } }, props.text)
    }

    function AuthForm(props) {
      const tabState = useState('login')
      const tab = tabState[0]
      const setTab = tabState[1]
      const uState = useState('')
      const username = uState[0]
      const setUsername = uState[1]
      const pState = useState('')
      const password = pState[0]
      const setPassword = pState[1]
      const bState = useState(false)
      const busy = bState[0]
      const setBusy = bState[1]
      const eState = useState('')
      const err = eState[0]
      const setErr = eState[1]

      const submit = async () => {
        if (busy) return
        setErr('')
        setBusy(true)
        try {
          const r = await call(tab, { username: String(username).trim(), password: password, device_id: getDeviceId() })
          if (!r.ok) {
            setErr(r.msg || L('操作失败', 'Failed'))
            return
          }
          props.onDone(r)
        } catch (e) {
          setErr(String((e && e.message) || e))
        } finally {
          setBusy(false)
        }
      }

      return h('div', { style: S.card }, [
        h('div', { key: 'tabs', style: S.row }, [
          h('button', { key: 'a', type: 'button', style: tab === 'login' ? S.btnPrimary : S.btn, onClick: () => setTab('login') }, L('登录', 'Sign in')),
          h('button', { key: 'b', type: 'button', style: tab === 'register' ? S.btnPrimary : S.btn, onClick: () => setTab('register') }, L('注册新账号', 'Create account')),
        ]),
        h('div', { key: 'u', style: { marginTop: 12 } }, [
          h('label', { key: 'l', style: S.label }, L('ToTonAI 账号', 'ToTonAI account')),
          h('input', { key: 'i', style: S.input, value: username, placeholder: L('3-32 位字母/数字/下划线', '3-32 letters/digits'), onChange: (e) => setUsername(e.target.value), autoComplete: 'username' }),
        ]),
        h('div', { key: 'p', style: { marginTop: 10 } }, [
          h('label', { key: 'l', style: S.label }, L('密码', 'Password')),
          h('input', { key: 'i', style: S.input, type: 'password', value: password, placeholder: L('至少 6 位', 'min 6 characters'), onChange: (e) => setPassword(e.target.value), autoComplete: 'current-password' }),
        ]),
        h('div', { key: 'act', style: { marginTop: 14 } }, [
          h('button', { key: 's', type: 'button', style: busy ? Object.assign({}, S.btnPrimary, { opacity: 0.6 }) : S.btnPrimary, disabled: busy, onClick: submit }, busy ? L('处理中…', 'Working…') : tab === 'login' ? L('登录', 'Sign in') : L('注册并登录', 'Create & sign in')),
        ]),
        h(Notice, { key: 'err', text: err, kind: 'error' }),
        h('div', { key: 'tip', style: { fontSize: 12, color: C.faint, marginTop: 10, lineHeight: 1.6 } }, L('账号密码只保存在这台电脑(~/.dsh-totonai/creds.json),不上传、不写进对话。', 'Credentials stay on this machine only (~/.dsh-totonai/creds.json).')),
      ])
    }

    /** token 数字口语化:350 万 / 1.0 亿 */
    function fmtTok(n) {
      n = Number(n || 0)
      if (n >= 100000000) return (n / 100000000).toFixed(1) + ' 亿'
      if (n >= 10000) {
        const w = n / 10000
        return (w >= 100 ? Math.round(w) : w.toFixed(1)) + ' 万'
      }
      return String(Math.round(n))
    }

    /** 会员卡片:周期抵扣额度、自然月统计与加油包余额分开展示 */
    function quotaLines(d) {
      const q = d.quota || {}
      const total = Number(q.monthly ?? q.total ?? 0)
      const used = Number(q.used || 0)
      const monthlyUsed = Number(q.monthlyUsed ?? used)
      const remain = Number(q.remain || 0)
      const lines = []
      if (total > 0) {
        lines.push(
          h('div', { key: 'q1' },
            (d.isFree ? L('抵扣额度: ', 'Credit: ') : L('本周期抵扣额度: ', 'Current-cycle credit: ')) +
            L('已用 ', 'used ') + fmtTok(used) + ' / ' + fmtTok(total) +
            (d.isFree ? '' : L('（自然月统计 ', ' (calendar month ') + fmtTok(monthlyUsed) + L('）', ')')) +
            L(' 抵扣额度,剩 ', ' credit, left ') + fmtTok(remain) + ' 抵扣额度' +
            (!d.isFree && Number(q.resetDays || 0) > 0 ? L(',', '') + ' ' + Number(q.resetDays) + L(' 天后恢复', ' days to reset') : '')),
        )
      } else if (!d.active) {
        lines.push(h('div', { key: 'q1' }, L('暂无可用额度,充值后开始计费。', 'No credit yet — recharge to start.')))
      }
      if (total > 0 || Number(q.bonus || 0) > 0) {
        lines.push(h('div', { key: 'q-price', style: { marginTop: 2, fontSize: 12, color: C.sub } },
          L('计价:官方标价 9 折(官方美元价按汇率折成人民币后打 9 折,比官方直充约便宜 10%);输入/输出分别折算,缓存命中按约 10% 计,超长上下文(>272k)部分模型整档 ×2。',
            'Pricing: 90% of official list price (~10% cheaper than paying official directly). Credit is metered per input/output token; cache hits cost ~10%; prompts over 272k bill at 2x on some models.')))
      }
      if (Number(q.overdrawn || 0) > 0) {
        lines.push(h('div', { key: 'q-overdrawn', style: { marginTop: 2, color: C.warn } }, L('检测到少量并发超额用量: ', 'Concurrent overage detected: ') + fmtTok(q.overdrawn) + L(' 抵扣额度，已停止后续请求。', ' credits. Further requests are blocked.')))
      }
      if (Number(q.bonus || 0) > 0) {
        lines.push(
          h('div', { key: 'q2', style: { marginTop: 2 } },
            L('加油包余额: ', 'Top-up credit: ') + fmtTok(q.bonus) + ' 抵扣额度' +
            (Number(q.bonusDays || 0) > 0 ? ' (' + Number(q.bonusDays) + L(' 天后到期)', ' days left)') : '')),
        )
      } else {
        lines.push(
          h('div', { key: 'q2', style: { marginTop: 2, color: C.faint } },
            L('加油包: 无(只加额度,不加模型权限)', 'Top-up: none')),
        )
      }
      return lines
    }

    function AccountCard(props) {
      const d = props.data || {}
      const refreshingState = useState(false)
      const refreshing = refreshingState[0]
      const setRefreshing = refreshingState[1]
      return h('div', { style: S.card }, [
        h('div', { key: 'hd', style: S.row }, [
          h('div', { key: 'u', style: { fontSize: 13, fontWeight: 600, color: C.text } }, d.username || ''),
          h('div', { key: 'lv', style: { fontSize: 12, padding: '2px 8px', borderRadius: 999, border: '1px solid ' + C.border, color: d.active ? C.ok : C.warn } }, d.active ? d.displayName || d.level : L('未开通', 'Inactive')),
        ]),
        d.active
          ? h('div', { key: 'kv', style: Object.assign({}, S.kv, { marginTop: 8 }) }, d.allowed === -1
              ? L('当前档位可用全部模型。', 'All models available on your plan.')
              : L('当前档位可用 ', 'Models available: ') + (d.allowed || 0) + L(' 个模型;模型选择器里能看到全部模型,标了「需升级」的就是当前档位调不了的,升级后即可解锁。', ' — locked ones are marked "需升级" in the picker.'))
          : h('div', { key: 'kv', style: Object.assign({}, S.kv, { marginTop: 8 }) }, L('当前未开通:注册后默认不能调用模型,在站点购买套餐后即可使用。', 'Not activated — subscribe on the site to unlock models.')),
        h('div', { key: 'quota', style: Object.assign({}, S.kv, { marginTop: 6 }) }, quotaLines(d)),
        h('div', { key: 'act', style: { marginTop: 10, display: 'flex', gap: 8 } }, [
          h('button', { key: 'r', type: 'button', style: S.btn, disabled: refreshing, onClick: async () => { setRefreshing(true); try { await props.onRefresh() } finally { setRefreshing(false) } } }, refreshing ? L('刷新中…', 'Refreshing…') : L('刷新状态', 'Refresh')),
          h('button', { key: 'o', type: 'button', style: S.btn, onClick: props.onLogout }, L('退出登录', 'Sign out')),
        ]),
      ])
    }

    /**
     * 线路卡片:火力全开(正价资源) / 省钱线路(现价计费)。
     * 开关是账号级的(/api/set_line),网页端侧边栏、DSH、其它第三方客户端共用同一份设置,
     * 所以这里改完,DSH 里直接发消息就生效,不需要重启或改模型配置。
     */
    function LineCard(props) {
      const d = props.data || {}
      const line = String(d.line || 'eco') === 'full' ? 'full' : 'eco'
      const on = line === 'full'
      const busyState = useState(false)
      const busy = busyState[0]
      const setBusy = busyState[1]
      const msgState = useState({ text: '', kind: 'warn' })
      const msg = msgState[0]
      const setMsg = msgState[1]
      const rGpt = Number(d.lineRatioGpt || 0)
      const rOther = Number(d.lineRatioOther || 0)
      const ratio = rGpt > 0 && rOther > 0
        ? L('GPT 系约 ' + rGpt.toFixed(2) + ' 倍、其他约 ' + rOther.toFixed(2) + ' 倍额度',
            'about ' + rGpt.toFixed(2) + '× for GPT models and ' + rOther.toFixed(2) + '× for others')
        : L('额度按贵价口径扣', 'credit is charged at the higher rate')
      const toggle = async () => {
        if (busy) return
        const target = on ? 'eco' : 'full'
        if (target === 'full') {
          const go = window.confirm(L(
            '打开「火力全开」后,请求改走正价资源,额度' + ratio + '。\n\n开关保存在你的账号上,网页端和其它客户端同步生效。是否打开?',
            'Turning on Fire mode routes requests to standard resources and charges ' + ratio + '.\n\nThe switch is stored on your account and applies to every client. Continue?'))
          if (!go) return
        }
        setBusy(true)
        setMsg({ text: '', kind: 'warn' })
        try {
          const r = await call('setLine', { line: target })
          if (!r.ok) {
            setMsg({ text: r.msg || L('切换失败', 'Failed'), kind: 'error' })
            return
          }
          setMsg({ text: target === 'full' ? L('已打开火力全开,下一条消息就按正价资源计费。', 'Fire mode is on.') : L('已切回省钱线路,按现价计费。', 'Back to saver mode.'), kind: 'ok' })
          await props.onRefresh()
        } catch (e) {
          setMsg({ text: String((e && e.message) || e), kind: 'error' })
        } finally {
          setBusy(false)
        }
      }
      return h('div', { style: S.card }, [
        h('div', { key: 'hd', style: S.row }, [
          h('div', { key: 't', style: { fontSize: 13, fontWeight: 600, color: C.text } }, L('火力全开', 'Fire mode')),
          h('div', { key: 'st', style: { fontSize: 12, padding: '2px 8px', borderRadius: 999, border: '1px solid ' + C.border, color: on ? C.warn : C.sub } },
            on ? L('开 · 正价资源', 'On · standard') : L('关 · 省钱线路', 'Off · saver')),
          h('button', {
            key: 'b',
            type: 'button',
            style: busy ? Object.assign({}, on ? S.btn : S.btnPrimary, { opacity: 0.6 }) : on ? S.btn : S.btnPrimary,
            disabled: busy,
            onClick: toggle,
          }, busy ? L('切换中…', 'Switching…') : on ? L('关闭', 'Turn off') : L('打开', 'Turn on')),
        ]),
        h('div', { key: 'd', style: { fontSize: 12, color: C.sub, marginTop: 8, lineHeight: 1.7 } },
          on
            ? L('当前走正价资源,额度' + ratio + '。想省额度就切回省钱线路。', 'Currently on standard resources: ' + ratio + '.')
            : L('当前是省钱线路,按现价计费。少数型号只在火力全开线路提供,调用时会被拦下并提示你打开。', 'On saver mode: current pricing. A few models are only served on Fire mode and will ask you to turn it on.')),
        h(Notice, { key: 'm', text: msg.text, kind: msg.kind }),
      ])
    }

    // 兜底清单:站点没下发 models(后台还是旧版)时用它,正常情况下以站点返回为准
    const TIER_MODELS_FALLBACK = {
      entry: [
        'deepseek/deepseek-v4-flash',
        'deepseek/deepseek-v4-flash-20260731',
        'bytedance/doubao-seed-2-1-turbo',
        'doubao-seed-2.0-mini',
        'doubao-seed-2.0-lite',
        'x-ai/grok-4.3',
        'x-ai/grok-4.2-reasoning',
        'x-ai/grok-4.2-non-reasoning',
        'x-ai/grok-4.2-fast-reasoning',
        'x-ai/grok-4.2-fast-non-reasoning',
        'x-ai/grok-4.1-fast',
        'x-ai/grok-4.1-fast-reasoning',
        'x-ai/grok-4.1-fast-non-reasoning',
        'x-ai/grok-code-fast-1',
        'openai/gpt-5.6-luna',
        'openai/gpt-6-luna',
        'openai/gpt-5.4-nano',
        'openai/gpt-5-mini',
        'openai/gpt-5-nano',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-3.0-flash-preview',
        'google/gemini-3.1-flash-lite',
        'google/gemini-3.5-flash-lite',
        'claude-4.5-haiku',
        'anthropic/claude-haiku-5.5',
        'z-ai/glm-5',
      ],
      pro: [
        'deepseek/deepseek-v4-flash',
        'deepseek/deepseek-v4-flash-20260731',
        'bytedance/doubao-seed-2-1-turbo',
        'doubao-seed-2.0-mini',
        'doubao-seed-2.0-lite',
        'x-ai/grok-4.3',
        'x-ai/grok-4.2-reasoning',
        'x-ai/grok-4.2-non-reasoning',
        'x-ai/grok-4.2-fast-reasoning',
        'x-ai/grok-4.2-fast-non-reasoning',
        'x-ai/grok-4.1-fast',
        'x-ai/grok-4.1-fast-reasoning',
        'x-ai/grok-4.1-fast-non-reasoning',
        'x-ai/grok-code-fast-1',
        'openai/gpt-5.6-luna',
        'openai/gpt-6-luna',
        'openai/gpt-5.4-nano',
        'openai/gpt-5-mini',
        'openai/gpt-5-nano',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-3.0-flash-preview',
        'google/gemini-3.1-flash-lite',
        'google/gemini-3.5-flash-lite',
        'claude-4.5-haiku',
        'anthropic/claude-haiku-5.5',
        'z-ai/glm-5',
        'openai/gpt-5',
        'openai/gpt-5.2',
        'openai/gpt-5.4',
        'openai/gpt-5.4-mini',
        'openai/gpt-5.6-terra',
        'openai/gpt-6-sol',
        'openai/gpt-6.1-sol',
        'openai/gpt-6.1-terra',
        'openai/gpt-6.2-sol',
        'google/gemini-4-carbon',
        'google/gemini-4-hydrogen',
        'anthropic/claude-sonnet-5',
        'claude-4.6-sonnet',
        'anthropic/claude-sonnet-5.5',
        'gemini-2.5-pro',
        'google/gemini-3.5-flash',
        'google/gemini-3.7-flash',
        'google/gemini-4-argon',
        'gemini-3.1-pro-preview',
        'deepseek/deepseek-v4-pro',
        'deepseek/deepseek-v4-pro-0813',
        'bytedance/doubao-seed-2-1-pro',
        'x-ai/grok-4.5',
        'x-ai/grok-4.6',
        'x-ai/grok-4.7',
        'z-ai/glm-5.1',
        'z-ai/glm-5.2',
        'z-ai/glm-5.3',
      ],
      ultimate: [
        'deepseek/deepseek-v4-flash',
        'deepseek/deepseek-v4-flash-20260731',
        'bytedance/doubao-seed-2-1-turbo',
        'doubao-seed-2.0-mini',
        'doubao-seed-2.0-lite',
        'x-ai/grok-4.3',
        'x-ai/grok-4.2-reasoning',
        'x-ai/grok-4.2-non-reasoning',
        'x-ai/grok-4.2-fast-reasoning',
        'x-ai/grok-4.2-fast-non-reasoning',
        'x-ai/grok-4.1-fast',
        'x-ai/grok-4.1-fast-reasoning',
        'x-ai/grok-4.1-fast-non-reasoning',
        'x-ai/grok-code-fast-1',
        'openai/gpt-5.6-luna',
        'openai/gpt-6-luna',
        'openai/gpt-5.4-nano',
        'openai/gpt-5-mini',
        'openai/gpt-5-nano',
        'gemini-2.5-flash',
        'gemini-2.5-flash-lite',
        'gemini-3.0-flash-preview',
        'google/gemini-3.1-flash-lite',
        'google/gemini-3.5-flash-lite',
        'claude-4.5-haiku',
        'anthropic/claude-haiku-5.5',
        'z-ai/glm-5',
        'openai/gpt-5',
        'openai/gpt-5.2',
        'openai/gpt-5.4',
        'openai/gpt-5.4-mini',
        'openai/gpt-5.6-terra',
        'openai/gpt-6-sol',
        'openai/gpt-6.1-sol',
        'openai/gpt-6.1-terra',
        'openai/gpt-6.2-sol',
        'google/gemini-4-carbon',
        'google/gemini-4-hydrogen',
        'anthropic/claude-sonnet-5',
        'claude-4.6-sonnet',
        'anthropic/claude-sonnet-5.5',
        'gemini-2.5-pro',
        'google/gemini-3.5-flash',
        'google/gemini-3.7-flash',
        'google/gemini-4-argon',
        'gemini-3.1-pro-preview',
        'deepseek/deepseek-v4-pro',
        'deepseek/deepseek-v4-pro-0813',
        'bytedance/doubao-seed-2-1-pro',
        'x-ai/grok-4.5',
        'x-ai/grok-4.6',
        'x-ai/grok-4.7',
        'z-ai/glm-5.1',
        'z-ai/glm-5.2',
        'z-ai/glm-5.3',
        'openai/gpt-5.5',
        'openai/gpt-5.6-sol',
        'anthropic/claude-opus-5',
        'anthropic/claude-opus-5.5',
        'anthropic/claude-4.7-opus',
        'anthropic/claude-4.8-opus',
        'claude-4.6-opus',
        'anthropic/claude-fable-5.2',
        'openai/gpt-6.3-astra',
        'openai/gpt-6.2-astra',
      ],
    }

    // 档位卡片里的模型清单:卡片窄,名称先按厂商归类再去掉重复前缀(gpt-5.4-mini -> 5.4-mini)
    const MODEL_VENDORS = [
      { label: 'GPT', test: /^gpt-/, cut: /^gpt-/ },
      { label: 'Claude', test: /^claude-/, cut: /^claude-/ },
      { label: 'Gemini', test: /^gemini-/, cut: /^gemini-/ },
      { label: 'DeepSeek', test: /^deepseek-/, cut: /^deepseek-/ },
      { label: '豆包', test: /^doubao-/, cut: /^doubao-/ },
      { label: 'Grok', test: /^grok-/, cut: /^grok-/ },
      { label: 'GLM', test: /^glm-/, cut: /^glm-/ },
    ]

    function modelTail(id) {
      const s = String(id || '')
      const i = s.lastIndexOf('/')
      return i >= 0 ? s.slice(i + 1) : s
    }

    function modelVendor(id) {
      const tail = modelTail(id)
      for (const v of MODEL_VENDORS) {
        if (v.test.test(tail)) return v
      }
      return null
    }

    function modelShort(id) {
      const tail = modelTail(id)
      const v = modelVendor(id)
      const cut = v ? tail.replace(v.cut, '') : tail
      return cut || tail
    }

    function tierModelLines(list) {
      const ids = (Array.isArray(list) ? list : []).map(String)
      const lines = []
      for (const v of MODEL_VENDORS) {
        const hit = ids.filter((id) => {
          const hitVendor = modelVendor(id)
          return hitVendor && hitVendor.label === v.label
        })
        if (hit.length) lines.push({ label: v.label, text: hit.map(modelShort).join(', ') })
      }
      const rest = ids.filter((id) => !modelVendor(id))
      if (rest.length) lines.push({ label: L('其他', 'Other'), text: rest.map(modelShort).join(', ') })
      return lines
    }

    /** 档位简介:只列代表模型和包含关系,不把全部模型铺出来 */
    const TIER_BRIEF = {
      entry: { zh: 'GPT 6-luna, Claude-haiku-5.5, Gemini 3.5-flash-lite, DeepSeek v4-flash 等 27 个模型', en: 'GPT 6-luna, Claude-haiku-5.5, Gemini 3.5-flash-lite, DeepSeek v4-flash, 27 models' },
      pro: { zh: 'GPT 6-sol, 6.1-sol, 6.1-terra, 6.2-sol, Claude-sonnet-5.5, Gemini-4-carbon + GO 27 个模型,共 55 个模型', en: 'GPT 6-sol, 6.1-sol, 6.1-terra, 6.2-sol, Claude-sonnet-5.5, Gemini-4-carbon + GO 27, 55 total' },
      ultimate: { zh: 'GPT 6.3-astra, 6.2-astra, Claude-fable-5.2, 4.8-opus + PLUS 55 个模型,共 65 个模型', en: 'GPT 6.3-astra, 6.2-astra, Claude-fable-5.2, 4.8-opus + PLUS 55, 65 total' },
    }

    /**
     * 档位下方的简介(10px 小字):代表模型 + 档位包含关系。
     * 站点未返回清单时退化为分组明细;再没有就只显示数量。
     */
    function TierModels(props) {
      const ids = Array.isArray(props.list) ? props.list : []
      const total = ids.length || Number(props.count || 0)
      if (!total) return null
      const brief = TIER_BRIEF[props.level]
      const lines = ids.length ? tierModelLines(ids) : []
      return h('div', { style: { marginTop: 8, paddingTop: 8, borderTop: '1px solid ' + C.border, fontSize: 10, lineHeight: 1.5, color: C.sub } }, [
        h('div', { key: 'cap', style: { color: C.faint } }, L('可用模型 ', 'Models ') + total + L(' 个', '')),
      ].concat(brief
        ? [h('div', { key: 'brief', style: { marginTop: 2, wordBreak: 'break-word' } }, L(brief.zh, brief.en))]
        : lines.length
          ? lines.map((ln) => h('div', { key: ln.label, style: { marginTop: 2, wordBreak: 'break-word' } }, [
              h('span', { key: 'v', style: { color: C.faint } }, ln.label + ' '),
              ln.text,
            ]))
          : [h('div', { key: 'only', style: { marginTop: 2, color: C.faint } }, L('明细以站点配置为准', 'Details follow the site config'))]))
    }

    function RechargeCard(props) {
      const data = props.data || {}
      const packages = props.quote || {}
      const topupMap = props.topups || {}
      const modelsMap = props.models || {}
      const tierCounts = props.tierModels || {}
      const pickState = useState({ level: 'pro', period: 'month', pay_type: 'wechat' })
      const pick = pickState[0]
      const setPick = pickState[1]
      const orderState = useState(null)
      const order = orderState[0]
      const setOrder = orderState[1]
      const claimState = useState({ busy: false, msg: '', kind: 'warn' })
      const claim = claimState[0]
      const setClaim = claimState[1]

      const levels = ['entry', 'pro', 'ultimate']
      const cur = packages[pick.level] || {}
      const curTopup = topupMap[pick.level] || null
      const amount = curTopup
        ? Number(curTopup.price || 0)
        : pick.period === 'year' ? Number(cur.year_price || 0) : Number(cur.month_price || 0)
      const qrUrl = (data.baseURL || '') + '/qrcode/' + pick.pay_type

      const start = () => {
        const no = 'TT' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 6).toUpperCase()
        setOrder({
          out_trade_no: no,
          amount: amount,
          level: pick.level,
          period: curTopup ? 'topup' : pick.period,
          display_name: curTopup ? curTopup.display_name : cur.display_name || pick.level,
          pay_type: pick.pay_type,
        })
        setClaim({ busy: false, msg: '', kind: 'warn' })
      }

      const claimPay = async () => {
        if (!order || claim.busy) return
        setClaim({ busy: true, msg: '', kind: 'warn' })
        try {
          const r = await call('claim', order)
          setClaim({ busy: false, msg: r.ok ? L('已提交核对,等站长开通(一般 5 分钟内)。', 'Submitted. The owner will activate it, usually within 5 minutes.') : r.msg || L('提交失败', 'Failed'), kind: r.ok ? 'ok' : 'error' })
        } catch (e) {
          setClaim({ busy: false, msg: String((e && e.message) || e), kind: 'error' })
        }
      }

      const copyNote = () => {
        const u = String(data.username || '')
        if (!u) return
        const done = () => setClaim({ busy: false, msg: L('已复制备注: ', 'Copied: ') + u + L(',付款时粘贴到备注栏', ' - paste it into the payment note'), kind: 'ok' })
        const fallback = () => {
          try {
            const ta = document.createElement('textarea')
            ta.value = u
            ta.style.position = 'fixed'
            ta.style.opacity = '0'
            document.body.appendChild(ta)
            ta.select()
            document.execCommand('copy')
            document.body.removeChild(ta)
            done()
          } catch (e) { }
        }
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(u).then(done, fallback)
          } else fallback()
        } catch (e) { fallback() }
      }

      return h('div', { style: S.card }, [
        h('div', { key: 'h', style: { fontSize: 13, fontWeight: 600, marginBottom: 10, color: C.text } }, L('开通 / 续费会员', 'Membership')),
        h('div', { key: 'lv', style: Object.assign({}, S.row, { flexWrap: 'wrap', alignItems: 'stretch' }) }, levels.map((k) => {
          const p = packages[k] || {}
          const on = pick.level === k
          return h('div', {
            key: k,
            role: 'button',
            tabIndex: 0,
            style: Object.assign({ flex: '1 1 150px', padding: '10px 12px', borderRadius: 10, cursor: 'pointer', border: '1px solid ' + (on ? C.text : C.border), background: on ? 'rgba(127,127,127,.10)' : 'transparent', color: C.text }, {}),
            onClick: () => setPick(Object.assign({}, pick, { level: k })),
          }, [
            h('div', { key: 'n', style: { fontSize: 13, fontWeight: 600 } }, p.display_name || k),
            h('div', { key: 'p', style: { fontSize: 12, color: C.sub, marginTop: 4 } }, '¥' + (p.month_price || 0) + L(' / 月', ' / mo')),
            h(TierModels, { key: 'models', level: k, list: modelsMap[k] && modelsMap[k].length ? modelsMap[k] : TIER_MODELS_FALLBACK[k], count: tierCounts[k] }),
          ])
        })),
        h('div', { key: 'per', style: Object.assign({}, S.row, { marginTop: 10 }) }, [
          h('button', { key: 'm', type: 'button', style: pick.period === 'month' ? S.btnPrimary : S.btn, onClick: () => setPick(Object.assign({}, pick, { period: 'month' })) }, L('月卡', 'Monthly')),
          h('button', { key: 'y', type: 'button', style: pick.period === 'year' ? S.btnPrimary : S.btn, onClick: () => setPick(Object.assign({}, pick, { period: 'year' })) }, L('年卡', 'Yearly')),
          h('button', { key: 'w', type: 'button', style: pick.pay_type === 'wechat' ? S.btnPrimary : S.btn, onClick: () => setPick(Object.assign({}, pick, { pay_type: 'wechat' })) }, L('微信', 'WeChat')),
          h('button', { key: 'a', type: 'button', style: pick.pay_type === 'alipay' ? S.btnPrimary : S.btn, onClick: () => setPick(Object.assign({}, pick, { pay_type: 'alipay' })) }, L('支付宝', 'Alipay')),
        ]),
        Object.keys(topupMap).length
          ? h('div', { key: 'tk', style: { marginTop: 12 } }, [
              h('div', { key: 'l', style: { fontSize: 12, color: C.sub } }, L('加油包(只加额度,不加模型权限)', 'Top-up (credit only, no plan upgrade)')),
              h('div', { key: 'g', style: Object.assign({}, S.row, { flexWrap: 'wrap', marginTop: 6 }) }, Object.keys(topupMap).map((k) => {
                const t = topupMap[k] || {}
                const on = pick.level === k
                return h('div', {
                  key: k,
                  role: 'button',
                  tabIndex: 0,
                  style: { flex: '1 1 120px', padding: '8px 10px', borderRadius: 10, cursor: 'pointer', border: '1px solid ' + (on ? C.text : C.border), background: on ? 'rgba(127,127,127,.10)' : 'transparent', color: C.text },
                  onClick: () => setPick(Object.assign({}, pick, { level: k })),
                }, [
                  h('div', { key: 'n', style: { fontSize: 12, fontWeight: 600 } }, t.display_name || k),
                  h('div', { key: 'p', style: { fontSize: 11, color: C.sub, marginTop: 3 } }, '¥' + (t.price || 0) + ' / ' + fmtTok(t.tokens) + ' 抵扣额度'),
                ])
              })),
            ])
          : null,
        order
          ? h('div', { key: 'ord', style: { marginTop: 12 } }, [
              h('div', { key: 'amt', style: { fontSize: 13, color: C.text } }, L('应付 ', 'Amount ') + '¥' + order.amount + ' · ' + (order.display_name || '') + ' · ' + L('订单号 ', 'Order ') + order.out_trade_no),
              h('img', { key: 'qr', src: qrUrl, alt: L('收款码', 'QR code'), style: S.qr }),
              h('div', { key: 'tip', style: { marginTop: 8, padding: '10px 12px', borderRadius: 8, border: '1px solid ' + C.warn, background: 'rgba(255,170,0,.10)', lineHeight: 1.7 } }, [
                h('div', { key: 't1', style: { fontSize: 13, fontWeight: 700, color: C.warn } }, L('付款备注必须填写: ', 'Payment note must be: ') + (data.username || '')),
                h('div', { key: 't2', style: { fontSize: 12, color: C.sub, marginTop: 4 } }, L('不写备注站长对不上账,开通会延迟。忘记备注的,加管理员 QQ 710361670 处理。', 'Without it the owner cannot match your payment. Forgot the note? Contact admin QQ 710361670.')),
                h('div', { key: 't3', style: { marginTop: 8 } }, [
                  h('button', { key: 'cp', type: 'button', style: S.btn, onClick: copyNote }, L('复制备注', 'Copy note')),
                ]),
              ]),
              h('div', { key: 'act', style: { marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' } }, [
                h('button', { key: 'c', type: 'button', style: claim.busy ? Object.assign({}, S.btnPrimary, { opacity: 0.6 }) : S.btnPrimary, disabled: claim.busy, onClick: claimPay }, claim.busy ? L('提交中…', 'Submitting…') : L('我已付款', 'I have paid')),
                h('button', { key: 'r', type: 'button', style: S.btn, onClick: props.onRefresh }, L('刷新状态', 'Refresh')),
              ]),
              h(Notice, { key: 'm', text: claim.msg, kind: claim.kind }),
            ])
          : h('div', { key: 'go', style: { marginTop: 12, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' } }, [
              h('button', { key: 'b', type: 'button', style: S.btnPrimary, disabled: !(amount > 0), onClick: start }, (L('生成收款码,应付 ', 'Pay ') + '¥' + amount)),
              h('div', { key: 't', style: { fontSize: 12, color: C.faint } }, L('个人收款码,付款后由站长核对开通', 'Manual activation after payment')),
            ]),
        h('div', { key: 'note', style: { fontSize: 12, color: C.faint, marginTop: 12, lineHeight: 1.7 } }, L('价格实时读取站点配置。个人收款码没有自动回调,开通由站长人工确认,这不是故障。', 'Prices come from the site config. Personal QR codes have no callback; activation is manual by design.')),
        h('div', { key: 'contact', style: { fontSize: 12, color: C.faint, marginTop: 6, lineHeight: 1.7 } }, L('官网 www.toton.pro · 客服 QQ 710361670', 'Site www.toton.pro · Support QQ 710361670')),
      ])
    }

    function SettingsSection() {
      const st = useState({ loading: true, loggedIn: false })
      const state = st[0]
      const setState = st[1]
      const q = useState(null)
      const quote = q[0]
      const setQuote = q[1]
      const tq = useState({})
      const topups = tq[0]
      const setTopups = tq[1]
      const mq = useState({})
      const models = mq[0]
      const setModels = mq[1]
      const tc = useState({})
      const tierCounts = tc[0]
      const setTierCounts = tc[1]
      const msgState = useState('')
      const msg = msgState[0]
      const setMsg = msgState[1]

      const loadStatus = async () => {
        setMsg('')
        try {
          const r = await call('status')
          if (!r.ok) {
            setState({ loading: false, loggedIn: false })
            setMsg(r.msg || L('读取状态失败', 'Failed to load'))
            return
          }
          setState(Object.assign({ loading: false }, r))
        } catch (e) {
          setState({ loading: false, loggedIn: false })
          setMsg(String((e && e.message) || e))
        }
      }

      const loadQuote = async () => {
        try {
          const r = await call('quote')
          if (r.ok) {
            setQuote(r.packages || null)
            setTopups(r.topups || {})
            setModels(r.models || {})
            setTierCounts(r.tierModels || {})
          }
        } catch (e) {
          // 价格读取失败时前端用空表,充值区按钮会禁用
        }
      }

      useEffect(() => {
        void loadStatus()
        void loadQuote()
      }, [])

      if (state.loading) {
        return h('div', { style: S.wrap }, h('div', { style: S.note }, L('加载中…', 'Loading…')))
      }

      const header = [
        h('div', { key: 'h', style: S.h }, 'ToTonAI'),
        h('div', { key: 'n', style: S.note }, L('账号登录、会员状态与充值都在这里完成;模型在会话的模型选择器里使用。', 'Account, membership and recharge all live here. Models are picked in the chat composer.')),
      ]

      if (!state.loggedIn) {
        return h('div', { style: S.wrap }, header.concat([
          h(AuthForm, { key: 'form', onDone: async () => { await loadStatus() } }),
          h(Notice, { key: 'm', text: msg, kind: 'error' }),
        ]))
      }

      return h('div', { style: S.wrap }, header.concat([
        h(AccountCard, { key: 'acct', data: state, onRefresh: loadStatus, onLogout: async () => { await call('logout'); await loadStatus() } }),
        h(LineCard, { key: 'line', data: state, onRefresh: loadStatus }),
        h(RechargeCard, { key: 'pay', data: state, quote: quote, topups: topups, models: models, tierModels: tierCounts, onRefresh: loadStatus }),
        h(Notice, { key: 'm', text: msg, kind: 'error' }),
      ]))
    }

    const name = 'dsh-totonai'
    // 用到 slots 服务必须先声明,否则 ctx.slots 读不到
    const inject = ['slots']
    function apply(ctx) {
      try {
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: 'dsh-totonai', order: 30, label: () => 'ToTonAI' }, SettingsSection),
        )
      } catch (error) {
        console.warn('[totonai] 设置页注册失败', error)
      }
    }

    module.exports = { name, inject, apply }
    return module.exports
  },
})
