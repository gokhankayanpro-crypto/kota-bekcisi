# kota-bekcisi

Claude Code'da yazı kutusunun hemen üstünde bağlam (konuşmanın doldurduğu alan) ve kota (5 saatlik / haftalık kullanım limiti) doluluğunu renkli bir şeritte gösterir. Masaüstü uygulamasında, mobilde, VS Code'da ve terminalde çalışır.

- Bağlam %50'yi (ya da 200 bin token'ı) geçince bildirim çıkarır ve "yeni konuya geçiyorsan /clear yaz" der.
- Şeritteki **Şimdi sıkıştır** düğmesi konuşmayı tek dokunuşla sıkıştırır (`/compact` ile aynı).
- Kota %80 ve %95'i geçince ayrıca uyarır.
- Şeridi çizmeyen uygulamalarda (ör. bulut oturumunu gösteren masaüstü/mobil uygulama) eşik aşılınca Claude'a görünmez bir not ekler; Claude da yanıtının sonuna uyarıyı yazar, böylece uyarı sohbetin içinde görünür.

Eşikleri değiştirmek için `hooks/register.tsx` başındaki sabitleri düzenleyin.

## Kurulum

Claude Code içinde:

```
/plugin install kota-bekcisi --marketplace gokhankayanpro-crypto/kota-bekcisi
```

Terminalden:

```
claude plugin install kota-bekcisi --marketplace gokhankayanpro-crypto/kota-bekcisi
```
