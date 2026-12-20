// Brza pretraga riječima (FTS5, trigram): indeks riječi za naziv, kataloške brojeve (spojene), kod motora, napomenu i broj šasije.
// Radi kao ranije „LIKE %riječ%“ (dio riječi bilo gdje), samo bez prolaska kroz sve dijelove,
// i još ne pazi na kvačice ni velika/mala slova (sajba, šajba i ŠAJBA nalaze isto).
// - tabela app_sp_fts: rowid = rowid dijela, pid = id dijela (provjera da se rowid nije promijenio)
// - okidači (triggers) drže indeks ažurnim kod unosa, izmjene i brisanja dijela
// - pri pokretanju: ako indeks ne odgovara dijelovima (novi uvoz, vraćena kopija), napravi se ponovo (~nekoliko sekundi)
// Ako SQLite nema FTS5/trigram, sve radi kao ranije (LIKE).
import { db, get } from './db.js';

const NC = c => `upper(replace(replace(replace(replace(${c},' ',''),'-',''),'.',''),'/',''))`;
// đ nema „kvačicu“ koju SQLite skida, pa se piše kao dj (isto i u onome što se traži)
const DJ = c => `replace(replace(${c},'Đ','DJ'),'đ','dj')`;
const COLS = r => `${DJ(r + '.title')}, ${NC(r + '.catalog_number')}, ${NC(r + '.catalog_number_manufacturer')}, ${r}.engine_code, ${DJ(r + '.note')}, ${r}.chassis_number, ${r}.id`;
const djw = s => String(s).replace(/Đ/g, 'DJ').replace(/đ/g, 'dj');

export let FTS = false;
try {
  // bez obzira na kvačice (sajba = ŠAJBA) i velika/mala slova; stariji SQLite (prije 3.45) samo velika/mala slova
  const mk = tok => db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS app_sp_fts USING fts5(title, c1, c2, eng, note, vin, pid UNINDEXED, tokenize='${tok}')`);
  try { mk('trigram remove_diacritics 1'); } catch { mk('trigram'); }
  db.exec(`CREATE TRIGGER IF NOT EXISTS app_sp_fts_ai AFTER INSERT ON spare_part BEGIN
  INSERT INTO app_sp_fts(rowid, title, c1, c2, eng, note, vin, pid) VALUES (new.rowid, ${COLS('new')});
END;
CREATE TRIGGER IF NOT EXISTS app_sp_fts_ad AFTER DELETE ON spare_part BEGIN
  DELETE FROM app_sp_fts WHERE rowid=old.rowid;
END;
CREATE TRIGGER IF NOT EXISTS app_sp_fts_au AFTER UPDATE OF id, title, catalog_number, catalog_number_manufacturer, engine_code, note, chassis_number ON spare_part BEGIN
  DELETE FROM app_sp_fts WHERE rowid=old.rowid;
  INSERT INTO app_sp_fts(rowid, title, c1, c2, eng, note, vin, pid) VALUES (new.rowid, ${COLS('new')});
END;`);
  // provjera: isti broj redova i svaki red indeksa pokazuje na isti dio
  const t = performance.now();
  const n = get('SELECT count(*) n FROM spare_part').n;
  const ok = get('SELECT count(*) n FROM app_sp_fts').n === n
    && !get('SELECT 1 x FROM app_sp_fts f LEFT JOIN spare_part s ON s.rowid=f.rowid WHERE s.id IS NOT f.pid LIMIT 1');
  if (!ok) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(`DELETE FROM app_sp_fts; INSERT INTO app_sp_fts(rowid, title, c1, c2, eng, note, vin, pid) SELECT s.rowid, ${COLS('s')} FROM spare_part s;`);
      db.exec('COMMIT');
    } catch (e) { db.exec('ROLLBACK'); throw e; }
    db.exec("INSERT INTO app_sp_fts(app_sp_fts) VALUES('optimize')");
    console.log(`[pretraga] indeks riječi napravljen za ${n} dijelova (${Math.round(performance.now() - t)} ms)`);
  }
  FTS = true;
} catch (e) {
  console.log('[pretraga] FTS5 nije dostupan, pretraga riječima radi preko LIKE:', e.message);
}

const phrase = s => '"' + String(s).replace(/"/g, '""') + '"';
// Uslov za jednu riječ: tekst kao dio naziva/koda motora/napomene/šasije, ili kao dio spojenog kataloškog broja.
// Vraća null kad se riječ ne može tražiti indeksom (kraća od 3 znaka) — tada ide stari LIKE.
export function ftsWord(word, catWord) {
  if (!FTS || [...word].length < 3 || catWord.length < 3) return null;
  return `{title eng note vin} : ${phrase(djw(word))} OR {c1 c2} : ${phrase(catWord)}`;
}
