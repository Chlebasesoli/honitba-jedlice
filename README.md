# Honitba Jedlice – 3D mapa

Interaktivní 3D mapa honitby Jedlice (CZ3113210121) u Nových Hradů. Skutečný terén, porost, cesty, potoky a pomístní názvy; členové do ní zakládají myslivecká zařízení (kazatelny, posedy, fotopasti, krmelce…) s fotkami a deníkem.

**Aplikace:** https://chlebasesoli.github.io/honitba-jedlice/

Na iPhonu ji otevři v Safari a dej Sdílet → Přidat na plochu. Pak se spouští jako normální aplikace a mapa funguje i bez signálu. Přihlašuje se e-mailem a heslem, přístup schvaluje správce (Nástroje → Členové).

Sdílená data (zařízení, deník, závory, hranice, fotky) jsou ve Firebase (Firestore, projekt `honitba-jedlice`), pravidla přístupu jsou v `firestore.rules`. Počasí a vítr bere aplikace přímo z MET Norway (yr.no). Stejná stránka běží i jako Claude artefakt, tam používá databázi Claude.

## Porostní mapa a naháňka

`web/mapa/` je 2D porostní mapa s naháňkou a 3D pohledem na leče, dostupná na `/mapa/` nebo z 3D mapy přes Nástroje. Přihlášení je stejné.

**Tenhle repozitář je veřejný.** Zařízení, slaniska, úlovky, kryty a naháňky sem proto nepatří. Jsou v databázi v dokumentu `nastaveni/porostni-mapa` a vidí je jen schválení členové. Nahrává je správce nebo člen s právem upravovat na `/mapa/#nahrat` ze souboru `jedlice-data.json`.

## Struktura

- `web/` – hotová aplikace (`index.html`, `app.js`, `lexikon.js`, Three.js z CDN) a připravená data v `web/data/`
  - `standalone.js` + `config.js` – napojení na Firebase (přihlášení, členové, fotky)
  - `sw.js`, `manifest.webmanifest`, `icon-*.png` – instalace na plochu a offline režim
- `.github/workflows/pages.yml` – každá změna ve `web/` se sama nasadí na GitHub Pages
- `firestore.rules` – kdo smí data číst a upravovat
- `tools/` – skripty, které data stáhnou a sestaví

## Jak sestavit data znovu

```bash
pip install -r requirements.txt
cd tools
python3 fetch.py        # výškopis DMR 5G, povrch DMP 1G, ortofoto (ČÚZK), dlaždice 1300 m
python3 vec.py          # ZABAGED, RÚIAN, Geonames
python3 honitba.py      # hranice honitby z Mysliveckého portálu ÚHÚL/NLI
python3 build_data.py   # -> web/data/*
```

Rozsah modelu a složka pro stažená data jsou v `tools/box.py` (S-JTSK / EPSG:5514, 6,5 × 6,5 km vycentrováno na honitbu).

## Zdroje dat

- © ČÚZK: DMR 5G, DMP 1G, Ortofoto ČR, ZABAGED, RÚIAN, Geonames (ags.cuzk.gov.cz)
- Hranice honitby: ÚHÚL / NLI – Myslivecký portál (geoportal.nli.gov.cz/wms_mysl). Hranice není právně závazná.

Stromy jsou rozmístěné dopočtem podle výšky porostu (DMP 1G − DMR 5G), ne podle jednotlivých korun.
