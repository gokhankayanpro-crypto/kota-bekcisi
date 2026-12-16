import { expect, test } from 'claude-code/testing'
import type { UsageUnit } from 'claude-code'

const BAND = {
  plugin: 'kota-bekcisi',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isFocused: false,
    isWorking: false,
    maxRows: 6,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 6 },
    view: {},
  },
} as const

const olc = (percent: number, kota: number) => ({
  context: { tokens: percent * 2000, window: 200_000, percent },
  rateLimits: [{ kind: 'five_hour', percentUsed: kota, resetsAt: '2026-12-16T18:50:00Z' }],
  changed: ['context', 'rateLimits'] as UsageUnit[],
})

test('şerit bağlamı ve kotayı her yüzeyde gösterir', async ($, on) => {
  on('clock.now', () => ({ value: Date.parse('2026-12-16T18:20:00Z') }))
  on('session.measure', (_, e) => ({ changed: e.changed }))
  await $.session.measure(olc(11, 56))

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^%11$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /5 saatlik kota/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /30 dk sonra sıfırlanır/ })).toBeDefined()
    expect(await ui.find({ key: 'sikistir' })).toBeUndefined()
    await ui.unmount()
  }
})

test('bağlam dolunca bir kez uyarır ve sıkıştır düğmesi çıkar', async ($, on) => {
  on('clock.now', () => ({ value: 0 }))
  const toasts: string[] = []
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  let sikistirildi = 0
  on('session.compact', (_, e) => {
    sikistirildi += 1
    return {
      messages: [{ role: 'user' as const, text: 'Özet', toolUses: [] }],
      trigger: e.trigger,
    }
  })
  on('session.usage', () => ({ value: { startedAt: 0, ...olc(5, 56) } }))

  await $.session.measure(olc(60, 56))
  await $.session.measure(olc(62, 56))
  expect(toasts.filter(t => /Bağlam/.test(t)).length).toBe(1)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect(await ui.find({ type: 'Text', text: /\/clear/ })).toBeDefined()
  await ui.press({ key: 'sikistir' })
  expect(sikistirildi).toBe(1)
  expect(toasts.at(-1)).toBe('Konuşma sıkıştırıldı.')
  await ui.unmount()
})

test('kota %80 geçince uyarır', async ($, on) => {
  const toasts: string[] = []
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.toast', (_, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  await $.session.measure(olc(10, 85))
  expect(toasts.some(t => /Kotanın %80/.test(t))).toBe(true)
})

test('bağlam doluyken Claude\'a uyarı notu eklenir, boşken eklenmez', async ($, on) => {
  const gelen: (readonly string[] | undefined)[] = []
  on('session.measure', (_, e) => ({ changed: e.changed }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.submit', (_, e) => {
    gelen.push(e.context)
    return { text: e.text, context: e.context }
  })

  await $.session.measure(olc(10, 20))
  await $.prompt.submit({ text: 'merhaba', wait: false, origin: { kind: 'composer' } })
  expect(gelen[0] ?? []).toHaveLength(0)

  await $.session.measure(olc(60, 20))
  await $.prompt.submit({ text: 'devam', wait: false, origin: { kind: 'composer' } })
  expect((gelen[1] ?? []).some(c => /\/clear/.test(c))).toBe(true)
})
