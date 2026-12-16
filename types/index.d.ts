export type Kota = { tur: string; yuzde: number; sifirlanma?: string }

export type Olcum = { baglam: number | null; token: number | null; kotalar: Kota[] }

export type Uyarilan = { baglam: number; kota: number }

declare module 'claude-code' {
  interface PluginState {
    'kota-bekcisi': { olcum: Olcum | null; uyarilan: Uyarilan }
  }
}
