import { atom, read, update } from 'claude-code'
import type { Register, SessionContextUsage, SessionRateLimit } from 'claude-code'

import type { Olcum, Uyarilan } from '../types'

// Yazı kutusunun üstünde bağlam ve kota doluluğunu gösteren şerit.
// Dolmaya yaklaşınca bildirim (toast) çıkarır ve "Şimdi sıkıştır" düğmesi sunar.

const olcumAtom = atom({ plugin: 'kota-bekcisi', key: 'olcum' } as const, null)
const uyarilanAtom = atom(
  { plugin: 'kota-bekcisi', key: 'uyarilan' } as const,
  { baglam: 0, kota: 0 },
)

// Eşikler (yüzde). Büyük pencereli modellerde yüzde düşük kalsa da
// 200 bin token üstü her mesajda pahalıdır, o yüzden token sınırı da var.
const BAGLAM_UYARI = 50
const BAGLAM_KRITIK = 75
const BAGLAM_TOKEN_UYARI = 200_000
const KOTA_UYARI = 80
const KOTA_KRITIK = 95

const olcumYap = (
  context: SessionContextUsage,
  rateLimits: readonly SessionRateLimit[],
): Olcum => ({
  baglam: context.percent ?? null,
  token: context.tokens ?? null,
  kotalar: rateLimits.map(r => ({
    tur: r.kind,
    yuzde: r.percentUsed,
    sifirlanma: r.resetsAt,
  })),
})

const baglamSeviyesi = (o: Olcum): number => {
  const yuzde = o.baglam ?? 0
  if (yuzde >= BAGLAM_KRITIK) return 2
  if (yuzde >= BAGLAM_UYARI || (o.token ?? 0) >= BAGLAM_TOKEN_UYARI) return 1
  return 0
}

const kotaSeviyesi = (o: Olcum): number => {
  const enYuksek = Math.max(0, ...o.kotalar.map(k => k.yuzde))
  if (enYuksek >= KOTA_KRITIK) return 2
  if (enYuksek >= KOTA_UYARI) return 1
  return 0
}

const kotaAdi = (tur: string): string =>
  tur === 'five_hour' ? '5 saatlik kota' : tur === 'seven_day' ? 'Haftalık kota' : 'Harcama limiti'

const kalanSure = (simdi: number, iso?: string): string => {
  if (!iso) return ''
  const ms = Date.parse(iso) - simdi
  if (!(ms > 0)) return ''
  const dakika = Math.round(ms / 60000)
  const saat = Math.floor(dakika / 60)
  if (saat >= 24) return `${Math.round(saat / 24)} gün sonra sıfırlanır`
  if (saat > 0) return `${saat} sa ${dakika % 60} dk sonra sıfırlanır`
  return `${dakika} dk sonra sıfırlanır`
}

const renk = (seviye: number): string =>
  seviye === 2 ? 'error' : seviye === 1 ? 'warning' : 'success'

export const register: Register = on => {
  // Mod yüklenince (ve her yeniden yüklemede) şeridi hemen doldur.
  on('session.start', async ($, e, next) => {
    const sonuc = await next(e)
    const { context, rateLimits } = await $.session.usage()
    await update($, olcumAtom, () => olcumYap(context, rateLimits))

    return sonuc
  })

  // Motor her turdan sonra ölçer: şeridi güncelle, eşik aşıldıysa bir kez uyar.
  on('session.measure', async ($, e, next) => {
    const olcum = olcumYap(e.context, e.rateLimits)
    await update($, olcumAtom, () => olcum)

    const once: Uyarilan = await read($, uyarilanAtom)
    const b = baglamSeviyesi(olcum)
    const k = kotaSeviyesi(olcum)

    if (b > once.baglam) {
      $.ui.toast(
        b === 2
          ? 'Bağlam %75\'i geçti. Yeni konuya geçerken /clear yaz ya da şeritteki "Şimdi sıkıştır"a dokun.'
          : 'Bağlam dolmaya başladı. Konu değişecekse /clear yaz.',
      )
    }
    if (k > once.kota) {
      $.ui.toast(
        k === 2
          ? 'Kotanın %95\'i doldu. Sıfırlanana kadar ara vermek iyi olur.'
          : 'Kotanın %80\'i doldu. Uzun işleri sonraya bırakmak iyi olabilir.',
      )
    }
    if (b !== once.baglam || k !== once.kota) {
      await update($, uyarilanAtom, () => ({ baglam: b, kota: k }))
    }

    return next(e)
  })

  // Bazı uygulamalar (ör. bulut oturumunu gösteren masaüstü/mobil) şeridi çizmiyor.
  // Bu yüzden eşik aşıldığında Claude'a görünmez bir not eklenir; Claude da
  // yanıtının sonuna uyarıyı yazar, böylece uyarı her uygulamada sohbette görünür.
  on('prompt.submit', async ($, e, next) => {
    const olcum = await read($, olcumAtom)
    if (olcum === null) return next(e)

    const b = baglamSeviyesi(olcum)
    const k = kotaSeviyesi(olcum)
    if (b === 0 && k === 0) return next(e)

    const kota =
      olcum.kotalar.find(x => x.tur === 'five_hour') ?? olcum.kotalar[0] ?? null
    const durum = [
      `bağlam %${Math.round(olcum.baglam ?? 0)}`,
      olcum.token ? `yaklaşık ${Math.round(olcum.token / 1000)} bin token` : '',
      kota ? `${kotaAdi(kota.tur)} %${Math.round(kota.yuzde)}` : '',
    ].filter(Boolean).join(', ')
    const not =
      `[kota-bekcisi] Ölçüm: ${durum}. Yanıtının EN SONUNA, ayrı bir paragraf olarak, ` +
      `kullanıcıya tek satırlık Türkçe bir uyarı yaz. ` +
      (b > 0
        ? `Bağlam uyarısı şöyle olsun: "⚠️ Bağlam doluyor (${durum}). Yeni bir konuya geçeceksen önce /clear yaz; ` +
          `aynı işe devam ediyorsan bir şey yapmana gerek yok, gerekince otomatik sıkıştırılacak." `
        : '') +
      (k > 0
        ? `Kota uyarısı ekle: kotanın %${Math.round(Math.max(...olcum.kotalar.map(x => x.yuzde)))}'i dolduğunu ve ara vermenin kotayı koruyacağını söyle. `
        : '') +
      `Bu not dışında bu ölçümden bahsetme.`

    return next({ ...e, context: [...(e.context ?? []), not] })
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const olcum = await read($, olcumAtom)

    if (e.props.hasSurvey || olcum === null || olcum.baglam === null) {
      return next(e)
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    const terminal = e.surface === 'terminal'
    const simdi = await $.clock.now()
    const b = baglamSeviyesi(olcum)
    const k = kotaSeviyesi(olcum)
    const baglamYuzde = Math.min(100, Math.round(olcum.baglam))
    const kota =
      olcum.kotalar.find(x => x.tur === 'five_hour') ?? olcum.kotalar[0] ?? null
    const kalan = kota ? kalanSure(simdi, kota.sifirlanma) : ''

    const sikistir = async () => {
      try {
        const sonuc = await $.session.compact()
        if ('skip' in sonuc) {
          $.ui.toast('Sıkıştırma yapılmadı.')
          return
        }
        const { context, rateLimits } = await $.session.usage()
        await update($, olcumAtom, () => olcumYap(context, rateLimits))
        $.ui.toast('Konuşma sıkıştırıldı.')
      } catch {
        $.ui.toast('Claude yanıt verirken sıkıştırılamıyor. Yanıt bitince tekrar dokun.')
      }
    }

    return (
      <Box flexDirection="column" gap="xs">
        <Box gap="sm" alignItems="center" flexWrap="wrap">
          <Text dimColor>Bağlam</Text>
          <Box
            width={terminal ? 10 : 64}
            height={terminal ? 1 : 0.3}
            backgroundColor={terminal ? 'userMessageBackground' : 'promptBorder'}
          >
            <Box
              width={`${baglamYuzde}%`}
              height={terminal ? 1 : 0.3}
              backgroundColor={renk(b)}
            />
          </Box>
          <Text color={renk(b)}>%{baglamYuzde}</Text>
          {kota ? <Text dimColor>· {kotaAdi(kota.tur)}</Text> : null}
          {kota ? <Text color={renk(k)}>%{Math.round(kota.yuzde)}</Text> : null}
          {kalan ? <Text dimColor>({kalan})</Text> : null}
        </Box>
        {b > 0 ? (
          <Box gap="sm" alignItems="center" flexWrap="wrap">
            <Text color={renk(b)}>
              Bağlam doluyor: yeni konuya geçiyorsan /clear yaz, aynı işe devam ediyorsan sıkıştır.
            </Text>
            <Button key="sikistir" label="Şimdi sıkıştır" onPress={sikistir} />
          </Box>
        ) : null}
        {k > 0 ? (
          <Text color={renk(k)}>
            Kotanın %{Math.round(Math.max(...olcum.kotalar.map(x => x.yuzde)))}'i doldu. Ara vermek kotanı korur.
          </Text>
        ) : null}
      </Box>
    )
  })
}
