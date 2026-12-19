# STANJE — delicdijelovi (pročitaj prvo)

Ažurirano: 20.12.2026.

## Šta je ovo
Ninov vlastiti program za otpad (zamjena za stari SPM na dijelovi.delicauto.com koji je napravio drugi programer).
Radi na istoj bazi kao stari program (MariaDB backup prebačen u SQLite). Cilj: potpuno ugasiti SPM i ne zavisiti od trećih lica.
Svi moduli su opisani u README.md. Sve izmjene upisuj i ovdje (STANJE.md).

## Server i objava
- VPS Contabo 158.220.96.229, folder `/var/www/delicdijelovi`, PM2 ime `delic-dijelovi`, adresa https://delicdijelovi.duckdns.org
- Cron povlači sa GitHuba (main) sam. Ručno: `cd /var/www/delicdijelovi && git pull && npm install --omit=dev && pm2 restart delic-dijelovi`
- Node 22.13+ (node:sqlite). Paket `sharp` (optional) pravi umanjene slike; bez njega sve radi, samo sporije slike.
- `.env` (nije na GitHubu): `QUICK_ADMIN=peendo@gmail.com` uključuje dugme „Admin” na prijavi (SAMO za testiranje — svako ko otvori adresu ulazi kao Nino). Ugasiti prije davanja radnicima:
  `sed -i '/^QUICK_ADMIN=/d' /var/www/delicdijelovi/.env && pm2 restart delic-dijelovi --update-env`
- `IMG_FALLBACK_URL` (ako je upisan): slike kojih nema lokalno skidaju se jednom sa starog servera i čuvaju.
- Spori upiti (> SLOW_MS, zadano 150 ms) se pišu u `pm2 logs delic-dijelovi`.

## Pravila rada
- Nino radi samo s telefona (Termius + GitHub). Komande mu daj jednu po jednu, gotove za kopiranje.
- OLX: ništa ne slati na OLX dok stari program radi (dogovor). OLX i sync sa shopom za sada ostaju u starom programu.
- Izgled: svijetao, bijel, minimalan; font Barlow (lokalno u /public/fonts); šifra dijela = žuta etiketa. Bez emotikona u interfejsu.
- Cijene koje program sam izračuna (prijedlozi) zaokružiti NAVIŠE na 5 KM.
- Kataloški brojevi se porede spojeni (bez razmaka/crtica), tačno taj broj.
- Prije push-a: `node --check` na izmijenjenim fajlovima, `node --no-warnings tools/test-pretraga.mjs <repo> <tmpdir>` i `node --no-warnings tools/test-shop-id.mjs <repo> <repo> <tmpdir>`, pogledati ekran na računaru i telefonu. Povećati `CACHE` u public/sw.js kad se mijenja izgled/JS.
- Nove tabele programa idu kao `app_*` (da uvoz starog backupa ostane isti).

## Urađeno (18.–20.12.2026)
- Novi svijetli izgled, meni po grupama (Prodaja, Magacin, Alati, Podešavanja), ikonice.
- Modul Gume (G-šifre).
- Cjenovnik vozila (cijena po vrsti dijela kad vozilo stigne; novi dio sam dobije cijenu), prijedlog cjenovnika iz prodaja (zaokruženo na 5 KM) i prepis sa drugog vozila istog modela.
- „Rekao sam kupcu” na svakom dijelu (iznos, ko, kad) + oznaka „rečeno X KM” u spisku.
- Artikal: svi podaci o autu (što fali na dijelu uzima se sa vozila-donora), slika lijevo prati skrolanje (kao SPM), istorija sklopljena.
- Početna: „Danas” (prodato, razlika od jučer, uneseno, nalozi, vraćeno, bez cijene), pretraga kao na webshopu, vozila u traci.
- Pretraga kao na webshopu (druga sesija, PR #3) i javna šifra za shop odmah pri unosu (PR #2).
- Brzina: spiskovi računaju slike samo za prikazane redove, indeksi, početna se prikazuje odmah, šifarnici keširani (telefon + server, ETag), umanjene slike se prave jednom, kataloški broj uvijek preko indeksa, brojanje pretrage riječima do 2000+.
- Prečice: `/` pretraga, `n` novi dio, `v` novo vozilo.

## Otvoreno / ideje
- Na pravoj bazi ~99.000 dijelova „na stanju bez cijene” — provjeriti da li su cijene u starom programu u drugoj tabeli/koloni i nisu prešle pri uvozu.
- Pretraga slobodnim riječima traje ~0,1–0,15 s (prolazi kroz sve dijelove); rješenje: FTS5 indeks za tekst.
- Cjenovnik vozila je po vrsti dijela, ne po strani (lijevi/desni far ista cijena) — dodati ako Nino traži.
- Prodaja guma još ne ulazi u Analitiku i otpremnice.
- Kad se pređe sa SPM: OLX objave i slanje stanja u delicauto shop (sada radi stari program).
- Ugasiti QUICK_ADMIN prije rada sa radnicima.
