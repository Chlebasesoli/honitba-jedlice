# Honitba Jedlice – 3D mapa

Interaktivní 3D mapa honitby Jedlice (CZ3113210121) u Nových Hradů. Skutečný terén, porost, cesty, potoky a pomístní názvy; členové do ní zakládají myslivecká zařízení (kazatelny, posedy, fotopasti, krmelce…) s fotkami a deníkem.

Běží jako Claude artefakt (sdílená databáze `zarizeni`, `denik`, `nastaveni/hranice`).

## Struktura

- `web/` – hotová stránka (`index.html`, `app.js`, Three.js z CDN) a připravená data v `web/data/`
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
