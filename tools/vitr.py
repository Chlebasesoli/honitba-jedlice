"""Předpověď větru pro honitbu Jedlice z MET Norway (yr.no, locationforecast 2.0, zdarma bez klíče).

Vypíše JSON pro dokument `nastaveni/vitr` v databázi mapy:
  {"upd": ISO čas modelu, "zdroj": "MET Norway (yr.no)", "h": [[ms, odkud°, m/s, °C, oblačnost %, srážky mm/h, tlak hPa, vlhkost %], …]}
Hodinová data na ~60 hodin dopředu. Mapa z nich bere vítr pro zvolený čas.
Spuštění: python3 tools/vitr.py > /tmp/vitr.json
"""
import json, sys, urllib.request
from datetime import datetime

LAT, LON, ALT = 48.748, 14.795, 700          # střed honitby
URL = f'https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={LAT}&lon={LON}&altitude={ALT}'


def main():
    req = urllib.request.Request(URL, headers={'User-Agent': 'honitba-mapa/1.0'})
    d = json.load(urllib.request.urlopen(req, timeout=60))
    pr = d['properties']
    rows = []
    for t in pr['timeseries']:
        ms = int(datetime.fromisoformat(t['time'].replace('Z', '+00:00')).timestamp() * 1000)
        i = t['data']['instant']['details']
        n1 = t['data'].get('next_1_hours', {}).get('details', {})
        if 'wind_speed' not in i or 'wind_from_direction' not in i: continue
        rows.append([ms, round(i['wind_from_direction']), round(i['wind_speed'], 1), round(i.get('air_temperature', 0), 1),
                     round(i.get('cloud_area_fraction', 0)), n1.get('precipitation_amount'),
                     round(i.get('air_pressure_at_sea_level', 0), 1), round(i.get('relative_humidity', 0))])
    rows = [r for r in rows if r[0] - rows[0][0] <= 60 * 3600 * 1000]
    json.dump({'upd': pr['meta']['updated_at'], 'zdroj': 'MET Norway (yr.no)', 'h': rows}, sys.stdout, separators=(',', ':'))


if __name__ == '__main__':
    main()
