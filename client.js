/**
 * dsh-global-memorise — Client half.
 *
 * Registers two things:
 * - `sidebar.panellist` list entry `global-memorise` (the left-sidebar button).
 * - `main` keyed slot `global-memorise` (the panel that button opens; the sidebar
 *   resolves a panel id to the `main` slot key of the same id).
 *
 * Plain JS + `React.createElement`: no build step, no primitives import.
 */

window.__ModuleLoader__.load({
  id: 'dsh-global-memorise',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    /** Host route registered by index.js. */
    const API = '/dsh-global-memorise/api'

    /** Panel id, shared by the sidebar entry and the main panel key. */
    const PANEL_ID = 'global-memorise'

    /** The three independent capability sections. */
    const SECTIONS = [
      {
        id: 'keyword',
        title: '关键字',
        hint: '用户消息里出现这个关键字时触发。',
        triggerLabel: '触发关键字',
        triggerPlaceholder: '233',
        actionLabel: '对应执行操作',
        actionPlaceholder: '仅回答，不执行任何 agent',
      },
      {
        id: 'task',
        title: '任务要求',
        hint: '用户消息里出现这类要求时触发。',
        triggerLabel: '触发内容',
        triggerPlaceholder: '解释代码',
        actionLabel: '对应执行操作',
        actionPlaceholder: '必须一步一步详细解释代码',
      },
      {
        id: 'person',
        title: '人物名称',
        hint: '用户消息里出现这个名称时触发。',
        triggerLabel: '触发名称',
        triggerPlaceholder: '张三',
        actionLabel: '对应执行操作',
        actionPlaceholder: '用对张三的专属口吻回答',
      },
    ]

    const styles = {
      root: {
        height: '100%',
        overflowY: 'auto',
        boxSizing: 'border-box',
        padding: '24px 28px 40px',
        color: 'var(--dsw-alias-label-primary)',
      },
      inner: { maxWidth: '720px', display: 'flex', flexDirection: 'column', gap: '12px' },
      title: { fontSize: '18px', fontWeight: 600, lineHeight: 1.4 },
      subtitle: {
        fontSize: '12.5px',
        lineHeight: 1.6,
        color: 'var(--dsw-alias-label-secondary)',
      },
      card: {
        border: '1px solid var(--dsw-alias-border-l1)',
        background: 'var(--dsw-alias-bg-layer-1)',
        borderRadius: '10px',
        padding: '14px 16px 16px',
        display: 'flex',
        flexDirection: 'column',
        gap: '10px',
      },
      cardHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' },
      cardTitle: { fontSize: '14px', fontWeight: 600 },
      hint: { fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary)' },
      field: { display: 'flex', flexDirection: 'column', gap: '4px' },
      fieldLabel: { fontSize: '12px', color: 'var(--dsw-alias-label-secondary)' },
      input: {
        width: '100%',
        boxSizing: 'border-box',
        padding: '7px 9px',
        fontSize: '13px',
        fontFamily: 'inherit',
        color: 'var(--dsw-alias-label-primary)',
        background: 'var(--dsw-alias-bg-base)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '6px',
        outline: 'none',
      },
      switch: {
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        fontSize: '12.5px',
        color: 'var(--dsw-alias-label-secondary)',
        cursor: 'pointer',
        userSelect: 'none',
      },
      save: {
        alignSelf: 'flex-start',
        padding: '6px 14px',
        fontSize: '13px',
        fontFamily: 'inherit',
        color: '#ffffff',
        background: 'var(--dsw-alias-button-primary-fill)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: '6px',
        cursor: 'pointer',
      },
      status: { fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-label-tertiary)' },
      statusError: { fontSize: '12px', lineHeight: 1.5, color: 'var(--dsw-alias-state-error-primary)' },
    }

    /**
     * Read the whole config from the Host.
     * @returns config object.
     */
    async function load() {
      const response = await fetch(API, { headers: { accept: 'application/json' } })
      const data = await response.json()
      if (!response.ok) throw new Error(data && data.error ? data.error : `HTTP ${response.status}`)
      return data
    }

    /**
     * Write one section back to the Host; other sections are untouched.
     * @param section - `keyword` | `task` | `person`.
     * @param value - that section's `{ enabled, trigger, action }`.
     * @returns the Host's echoed payload.
     */
    async function save(section, value) {
      const response = await fetch(API, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ section, value }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data && data.error ? data.error : `HTTP ${response.status}`)
      return data
    }

    /**
     * One capability card: switch, two inputs, one save button.
     * @param props - section descriptor plus current value and callbacks.
     * @returns the rendered card.
     */
    function Section({ section, value, busy, onToggle, onChange, onSave }) {
      return h(
        'div',
        { style: styles.card },
        h(
          'div',
          { style: styles.cardHead },
          h('div', { style: styles.cardTitle }, section.title),
          h(
            'label',
            { style: styles.switch },
            h('input', {
              type: 'checkbox',
              checked: value.enabled,
              onChange: (event) => onToggle(event.target.checked),
            }),
            '启用',
          ),
        ),
        h('div', { style: styles.hint }, section.hint),
        h(
          'div',
          { style: styles.field },
          h('span', { style: styles.fieldLabel }, section.triggerLabel),
          h('input', {
            style: styles.input,
            type: 'text',
            value: value.trigger,
            placeholder: section.triggerPlaceholder,
            spellCheck: false,
            onChange: (event) => onChange({ trigger: event.target.value }),
          }),
        ),
        h(
          'div',
          { style: styles.field },
          h('span', { style: styles.fieldLabel }, section.actionLabel),
          h('input', {
            style: styles.input,
            type: 'text',
            value: value.action,
            placeholder: section.actionPlaceholder,
            spellCheck: false,
            onChange: (event) => onChange({ action: event.target.value }),
          }),
        ),
        h(
          'button',
          { style: styles.save, type: 'button', disabled: busy, onClick: onSave },
          busy ? '保存中…' : '保存',
        ),
      )
    }

    /**
     * The global-memory panel.
     * @returns the panel.
     */
    function Panel() {
      const [config, setConfig] = React.useState(null)
      const [saving, setSaving] = React.useState(null)
      const [status, setStatus] = React.useState({ text: '', error: false })

      React.useEffect(() => {
        let live = true
        load()
          .then((data) => {
            if (live) setConfig(data.config)
          })
          .catch((error) => {
            if (live) setStatus({ text: `读取失败：${error.message}`, error: true })
          })
        return () => {
          live = false
        }
      }, [])

      /**
       * Persist one section only; the other two are left untouched.
       * @param id - `keyword` | `task` | `person`.
       * @param override - optional section value to save instead of the draft.
       */
      const saveSection = (id, override) => {
        const section = SECTIONS.find((item) => item.id === id)
        const value = override || config[id]
        setSaving(id)
        setStatus({ text: `${section.title} 保存中…`, error: false })
        save(id, value)
          .then((data) => {
            setConfig(data.config)
            setStatus({ text: `${section.title} 已保存：${data.path}`, error: false })
          })
          .catch((error) => {
            setStatus({ text: `${section.title} 保存失败：${error.message}`, error: true })
          })
          .finally(() => {
            setSaving(null)
          })
      }

      /** Patch one section of the draft. */
      const patch = (id, changes) => {
        setConfig((current) => {
          if (current === null) return current
          return { ...current, [id]: { ...current[id], ...changes } }
        })
      }

      const body =
        config === null
          ? [h('div', { key: 'loading', style: styles.hint }, '正在读取配置…')]
          : SECTIONS.map((section) =>
              h(Section, {
                key: section.id,
                section,
                value: config[section.id],
                busy: saving === section.id,
                onToggle: (enabled) => {
                  const next = { ...config[section.id], enabled }
                  patch(section.id, { enabled })
                  saveSection(section.id, next)
                },
                onChange: (changes) => patch(section.id, changes),
                onSave: () => saveSection(section.id),
              }),
            )

      return h(
        'div',
        { style: styles.root },
        h(
          'div',
          { style: styles.inner },
          h('div', { style: styles.title }, '全局记忆'),
          h(
            'div',
            { style: styles.subtitle },
            '三个能力互相独立、各自保存：用户新消息命中某个能力的触发内容时，把该能力的执行操作注入这一轮；后续没有命中的消息会自动失效。同一能力的同一条消息只触发一次。',
          ),
          ...body,
          status.text === ''
            ? null
            : h('div', { style: status.error ? styles.statusError : styles.status }, status.text),
        ),
      )
    }

    /**
     * Sidebar glyph for the panel row.
     * @param props - the sidebar's icon share (`size`, `active`).
     * @returns decorative svg.
     */
    function EntryIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 16 16',
          fill: 'none',
          'aria-hidden': true,
          style: { display: 'block' },
        },
        h('path', {
          d: 'M3.2 3.2h9.6v7.2l-4.8 2.4-4.8-2.4z',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M6 6.1h4M6 8.3h2.9',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
        }),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('main', () =>
          ctx.slots.register({ name: 'main', key: PANEL_ID }, Panel),
        )
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            { name: 'sidebar.panellist', id: PANEL_ID, order: 20, label: '全局记忆' },
            EntryIcon,
          ),
        )
      },
    }
  },
})