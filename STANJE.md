# STANJE — delicdijelovi (pročitaj prvo)

Ažurirano: 25.12.2026.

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
- Prije push-a: `node --check` na izmijenjenim fajlovima, `node --no-warnings tools/test-pretraga.mjs <repo> <tmpdir>`, `node --no-warnings tools/test-shop-id.mjs <repo> <repo> <tmpdir>` i `node --no-warnings tools/test-gume.mjs <repo> <tmpdir>`, pogledati ekran na računaru i telefonu. Povećati `CACHE` u public/sw.js kad se mijenja izgled/JS.
- Nove tabele programa idu kao `app_*` (da uvoz starog backupa ostane isti).
- Nino je 20.12.2026. rekao: Claude pusha direktno na main, bez Codexovog pregleda (grana codex/saradnja-claude se ne spaja).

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

## Urađeno 20.12.2026.
- Brza pretraga riječima (FTS5, `server/partfts.js`): tabela `app_sp_fts` (trigram) za naziv, oba kataloška broja (spojeno), kod motora, napomenu i šasiju; okidači je drže ažurnom; pri pokretanju se provjeri da odgovara dijelovima i po potrebi napravi ponovo (~1 s na 100.000 dijelova). Na 100.000 probnih dijelova: rijetke riječi ~100 ms → ispod 1 ms, brojanje ~100 ms → 2–25 ms. Rezultati isti kao ranije, plus: ne pazi na kvačice i velika/mala slova (sajba = ŠAJBA, đ = dj). Riječi kraće od 3 znaka i dalje idu preko LIKE. Ako server nema FTS5, sve radi kao prije.
- Gume u prodaji: dugme „Prodaj” na gumi otvara isti prozor kao dio (kupac, plaćanje, brza pošta) i pravi otpremnicu; gume mogu biti na otpremnici s dijelovima (`app_doc_item.tire_id`, `sale_id = 'tire:<id istorije>'`). Povrat gume pokazuje garanciju, otpremnica pokazuje da je guma vraćena.
- Gume u Analitici i „Danas”: promet, prodato, povrati, po danima, po radnicima, prosjek, cjenovni razredi, dan×sat uključuju gume (`SALES` u tires.js); nova kartica „Prodatih guma” (komada, promet, na stanju) i „GUME” u najprodavanijim vrstama. Provjera: `tools/test-gume.mjs`.
- Meni na telefonu: dugme Nazad (Android) zatvara otvoren meni umjesto da ide na prethodni ekran; izbor stavke u meniju ne ostavlja meni u istoriji (Nazad vodi na ekran prije). `openMenu/closeMenu` u public/js/app.js. Dodir bilo gdje pored menija (zatamnjeni dio, `.side-bg`) zatvara meni.

## Urađeno 25.12.2026.
- `/shop-api/parts` (i `/shop-api/parts/:id`): uz svaki dio `vehicleId` (= `vehicle.id`, stalan) i `donor` (marka, model, godište, kod motora, gorivo, kW, km, mjenjač, glavna slika) za karticu „Vozila za dijelove“ na bazadijelova.com. Dio bez vozila ili obrisano vozilo: oba `null`. Šasija, napomena i nabavna cijena se ne šalju. Slike vozila skupno po stranici.
- Slika vozila traži punu javnu adresu: u `.env` upisati `APP_PUBLIC_URL=https://delicdijelovi.duckdns.org`; bez toga `image` = null. Potrebno tek kad Baza pređe na ovaj program: sada stanje čita iz webshopa (`delicauto-shop`, `lib/bazafeed.js`), gdje su ista polja dodana. ID vozila je tamo druga vrijednost (`v-<šifra>`), pa će Baza pri prelasku napraviti vozila ponovo.

## Otvoreno / ideje
- Na pravoj bazi ~99.000 dijelova „na stanju bez cijene” — provjeriti da li su cijene u starom programu u drugoj tabeli/koloni i nisu prešle pri uvozu.
- Cjenovnik vozila je po vrsti dijela, ne po strani (lijevi/desni far ista cijena) — dodati ako Nino traži.
- Pretraga gore (globalna) i Nalozi još traže naziv preko LIKE — mogu na isti FTS ako zatreba.
- Kad se pređe sa SPM: OLX objave i slanje stanja u delicauto shop (sada radi stari program).
- Ugasiti QUICK_ADMIN prije rada sa radnicima.
