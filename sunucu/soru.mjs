// Botun soruyu anlaması: yazım hataları. "bu gece dın varmı", "bugece don", "cumartsi don varmi" yazılınca da doğru geceye
// cevap verilsin. Burada sadece metin onarılır; konu ve gün yine api/risk.mjs'teki kurallarla bulunur.

const SADE = { ı: 'i', ö: 'o', ü: 'u', ş: 's', ç: 'c', ğ: 'g', â: 'a', î: 'i', û: 'u' }
const sade = (s) => s.replace(/[ıöüşçğâîû]/g, (h) => SADE[h])

// Zaman sözleri: yanlış anlaşılırsa yanlış gece söylenir, bu yüzden tahminle düzeltilince çiftçiye bildirilir
const ZAMAN = ['pazartesi', 'cumartesi', 'çarşamba', 'perşembe', 'evvelsi', 'yarın', 'akşam', 'sabah', 'hafta', 'pazar', 'gece', 'cuma', 'salı', 'bugün', 'gün']
const TAHMINSIZ = new Set(['sali', 'bugun', 'gun']) // bunlara benzeyen çok kelime var ("sarı", "dalı", "gül"), tahmin yürütülmez
const KISALTMA = { pzt: 'pazartesi', pts: 'pazartesi', crs: 'çarşamba', prs: 'perşembe', cmt: 'cumartesi', cts: 'cumartesi', pzr: 'pazar' }
// Konu sözleri ve zaten tanınmalarına yeten kökleri
const KONU = { yağmur: 'yagmur', rüzgâr: 'ruzgar', sulama: 'sula', gübre: 'gubre', hastalık: 'hastal', sıcaklık: 'sicak', kırağı: 'kiragi' }
// Bir harf farkla zaman sözüne benzeyen ama başka anlama gelen kelimeler: "yarım saat", "gece yarısı", "geç", "hata", "saban"
const BASKA = new Set(['yarim', 'yari', 'gec', 'gecse', 'ece', 'hece', 'azar', 'aksa', 'alsam', 'asam', 'hata', 'hatta', 'saban', 'ucma', 'evvel'])
const EK = /^(y?[aeiu]|[dt][ae]n?|n[iu]n|s[iu](n[iae]|nd[ae]n?)?|k[iu]|l[ae]r[iu]?|leyin)$/
const EK_SONDA = /(y[aeiu]|[dt][ae]n?|n[iu]n|[aeiu])$/

// Yan yana iki tuş mu? ı ile i aynı tuş sayılır (u ile o arasında)
const TUSLAR = [['qwertyuiop', 0], ['asdfghjkl', 0.25], ['zxcvbnm', 0.75]]
const tus = (h) => TUSLAR.map(([sira, kayma], y) => [sira.indexOf(h), kayma, y]).filter(([x]) => x >= 0).map(([x, kayma, y]) => [x + kayma, y])[0]
function yanTus(a, b) {
  const p = tus(a), q = tus(b)
  return !!p && !!q && Math.abs(p[1] - q[1]) <= 1 && Math.abs(p[0] - q[0]) <= (p[1] === q[1] ? 1 : 0.9)
}
// Kısa kelimede tek hata: eksik harf, çift basılmış harf, yer değiştirmiş iki harf ya da yan tuş.
// Rastgele tek harf farkı kabul edilmez: "yarın" ile "yakın", "yazın" ve "yayın" da bir harf farklıdır.
function tekHata(yazilan, kelime) {
  let i = 0
  while (i < yazilan.length && yazilan[i] === kelime[i]) i++
  const y = yazilan.slice(i), k = kelime.slice(i)
  if (y.length + 1 === k.length) return y === k.slice(1)
  if (y.length === k.length + 1) return y.slice(1) === k && y[0] === yazilan[i - 1]
  if (y.length !== k.length || !y) return false
  return (yanTus(y[0], k[0]) && y.slice(1) === k.slice(1)) || (y[0] === k[1] && y[1] === k[0] && y.slice(2) === k.slice(2))
}
// İki kelime arasındaki harf hatası sayısı (ekleme, silme, değiştirme, komşu iki harfin yer değiştirmesi)
function hataSayisi(a, b) {
  const d = [...Array(a.length + 1)].map((_, i) => [i])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  }
  return d[a.length][b.length]
}
// Harf atlayarak yazılmış: "cumrtsi", "çrşmba". En çok iki harf eksik olabilir; yoksa "pembe" de "perşembe" sayılır.
const harfAtlamis = (y, k) => y.length >= k.length - 2 && y[0] === k[0] && [...y].reduce((i, h) => (i < 0 ? i : k.indexOf(h, i) + 1 || -1), 0) > 0
const benziyor = (y, k) => !TAHMINSIZ.has(k) && (k.length >= 7 ? hataSayisi(y, k) <= 1 || harfAtlamis(y, k) : y.length >= 3 && tekHata(y, k))

// Kelimenin doğru yazılışı: { kelime, tahmin } ya da null (dokunma)
function tani(yazilan) {
  const y = sade(yazilan)
  if (KISALTMA[y]) return { kelime: KISALTMA[y], tahmin: true }
  if (y === 'dunku') return { kelime: 'dün' }
  // Harfleri doğru, sadece Türkçe karakter ya da ek farkı var: "pazartesı", "carsambaya"
  for (const k of ZAMAN) {
    if (y.startsWith(sade(k)) && (y.length === k.length || EK.test(y.slice(k.length)))) return { kelime: k + yazilan.slice(k.length) }
  }
  if (Object.values(KONU).some((kok) => y.includes(kok))) return null
  for (const aday of [y, y.replace(EK_SONDA, '')]) {
    if (BASKA.has(aday)) return null
    const k = ZAMAN.find((x) => benziyor(aday, sade(x)))
    if (k) return { kelime: k, tahmin: true }
  }
  if (ZAMAN.some((k) => y.startsWith(sade(k)))) return null // "haftalık", "hastalık" değildir
  const konu = Object.keys(KONU).find((k) => tekHata(y, sade(k)))
  return konu ? { kelime: konu } : null
}

// Bitişik yazılanlar: "bugece", "yarıngece", "öbürgün", "donvarmı". "bugün" tek kelimedir.
function ayir(w) {
  const y = sade(w)
  const zaman = /^(bu|yarin|dun|gecen|obur|ertesi)(?=gece|aksam|sabah|gun)/.exec(y)
  if (zaman && !y.startsWith('bugun')) return `${w.slice(0, zaman[0].length)} ${w.slice(zaman[0].length)}`
  const soru = /^(.{2,}?)(var|olur|vurur)(?=m[iu])/.exec(y)
  return soru ? `${w.slice(0, soru[1].length)} ${w.slice(soru[1].length)}` : w
}

// "don" üç harftir: bir harfi yanlış yazılınca çoğu kez başka bir kelimeye döner (son, ton, on, dan, dün). Bu yüzden ancak
// yeri uyuyorsa "don" sayılır: hemen ardından "var mı", "olur mu" geliyorsa ya da soruda ondan başka sadece zaman sözü varsa.
const DON_SORUSU = /^(var(mi|midir)?|olur(mu)?|olacak(mi)?|vurur(mu)?|vuracak(mi)?|yapar(mi)?|tutar(mi)?|duser(mi)?|bekleniyor(mu)?|riski|tehlikesi|ihtimali)$/
const SAYI = /^(\d+|kac|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on|yirmi)$/
const DOLGU = /^(m[iu]|bu|acaba|peki|selam|merhaba|obur|ertesi)$/
const KELIME_OLAN = new Set(['dan', 'den', 'din', 'son', 'ton', 'on', 'do', 'dol', 'doz', 'yon', 'fon', 'kon'])
function donYeri(w, ham) {
  if (ham.some((x) => /don|ayaz|so[ğg]uk|k[ıi]ra[ğg][ıi]|buz/.test(x))) return -1 // zaten yazmış
  const zamanMi = (x) => ZAMAN.some((k) => x.startsWith(sade(k)))
  const gelecek = w.some((x, i) => (x === 'bu' && ['gece', 'aksam'].includes(w[i + 1])) || x.startsWith('yarin'))
  return w.findIndex((x, i) => {
    if (x.length > 4 || hataSayisi(x, 'don') > 1 || SAYI.test(w[i - 1] || '')) return false
    const soruyor = DON_SORUSU.test(w[i + 1] || '') && !/^m[iu]yd/.test(w[i + 2] || '')
    if (soruyor) return true // "dun varmı" da buraya gelir; "dün var mıydı" gelmez
    if (!w.every((y, j) => j === i || zamanMi(y) || DOLGU.test(y))) return false
    return x === 'dun' ? gelecek : !KELIME_OLAN.has(ham[i]) || (gelecek && !['son', 'on'].includes(x))
  })
}

// Dönüş: { s: küçük harfli, onarılmış soru, tahminler: [[yazılan, anlaşılan]] }
// tahminler boş değilse ne sorulduğundan emin değiliz; bot cevaba hangi geceyi anlattığını söyleyerek başlar.
export function soruyuAnla(soru) {
  const tahminler = []
  const metin = (soru || '').normalize('NFC').toLocaleLowerCase('tr-TR').replace(/\u0307/g, '').replace(/\p{L}+/gu, ayir)
  const p = metin.split(/([\p{L}\p{N}]+)/u) // tek sıradakiler kelime, çift sıradakiler ara
  for (let i = 1; i < p.length; i += 2) {
    // "öbürsü gün", "öbür gece", "evvelki gece" -> "öbür gün", "öbür gün gece", "evvelsi gün gece"
    const gunu = /^(ob[iu]r|ertesi|evvel(?=[sk]i$))(s[iu]|k[iu])?$/.exec(sade(p[i]))?.[1]
    if (gunu) {
      p[i] = `${{ ertesi: 'ertesi', evvel: 'evvelsi' }[gunu] || 'öbür'}${/^gun/.test(sade(p[i + 2] || '')) ? '' : ' gün'}`
      continue
    }
    const t = tani(p[i])
    if (t?.tahmin) tahminler.push([p[i], t.kelime])
    if (t) p[i] = t.kelime
  }
  const ham = p.filter((_, i) => i % 2)
  const yer = donYeri(ham.map(sade), ham)
  if (yer >= 0) {
    tahminler.push([ham[yer], 'don'])
    p[2 * yer + 1] = 'don'
  }
  return { s: p.join('').replace(/(?<!\p{L})bu g[üu]n(?!\p{L})/gu, 'bugün'), tahminler }
}
