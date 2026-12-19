# Saradnja Claude i Codex

Pre rada proveri repozitorijum, granu, poslednji commit, lokalne izmene, pravila projekta i otvorene zadatke i PR-ove. Ako nemaš pristup, reci šta nedostaje i radi samo sa dostavljenom verzijom.

Jedan zadatak ima jednog autora i jednog recenzenta. Vlasnik bira autora. Drugi agent pregleda istu verziju bez menjanja autorove grane. Ako se posao deli, odredi zasebne zadatke i fajlove. Za preklapanje prvo dogovori redosled. Koristi zasebne radne direktorijume pri paralelnom radu.

Prati zadatak u GitHub Issue ako postoji, inače u razgovoru. Beleži cilj, uslove uspeha, autora, granu i status (planirano, u radu, blokirano, za pregled, završeno). Koristi claude/<oznaka>-<opis> ili codex/<oznaka>-<opis> od ažurne glavne grane. Sačuvaj tuđe izmene. Ne šalji tajne ni podatke kupaca.

Pokreni relevantne provere iz projekta. Na kraju predaj izveštaj prema PRIMOPREDAJA.md. Recenzent proverava razliku prema osnovnoj grani i uslove uspeha, navodi problem, lokaciju i način provere. Posle ispravke ponovi proveru na novom commitu. Ne tvrdi da je drugi agent pregledao rad bez njegovog izveštaja.

Za objavu poruka i izmena na GitHubu prati ovlašćenja vlasnika. Pre slanja proveri da li grana pokreće objavu sajta. Bez izričitog odobrenja vlasnika nema spajanja u main, produkcijske objave niti brisanja podataka.

## peendogit/Delicdijelovi

Za izmjene magacina provjeri na probnim podacima da prikaz dijela i stanje zaliha ostaju usklađeni. Ako zadatak utiče na oba projekta, navedi oba commita i redoslijed primjene. Ne pretpostavljaj da projekti dijele bazu.
