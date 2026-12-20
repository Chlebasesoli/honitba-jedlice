# iHonitba v Claudovi

Konektor (vzdálený MCP server), přes který Claude ovládá mysliveckou aplikaci [iHonitba](https://app.ihonitba.cz/) – na webu claude.ai, v desktopové aplikaci i v mobilní aplikaci Claude na iPhonu a Androidu.

V Claudovi pak stačí napsat třeba:

- „Co jsme letos ulovili? Rozděl to podle druhů.“
- „Zapiš mi úlovek: srnec, dnes ráno v 7:15, 18 kg.“
- „Je zítra večer volná kazatelna U Buku? Když jo, zarezervuj mi ji od 16 do 20.“
- „Jaké akce máme v lednu?“ / „Založ výroční schůzi na 10. 1. v 17:00.“
- „Zapiš mi 3 hodiny brigády včera, oprava zařízení.“
- „Kolik nám zbývá do splnění plánu lovu u divočáka?“

Claude se před každým zápisem, změnou nebo smazáním zeptá na potvrzení.

## Co umí

| Nástroj | Co dělá |
|---|---|
| `moje_honitby` | kdo je přihlášený a ke kterým honitbám má přístup |
| `ciselnik` | číselníky iHonitby (druhy zvěře, pohlaví, věkové kategorie, typy akcí…) |
| `clenove` | členové honitby |
| `ulovky` / `zapsat_ulovek` | kniha úlovků, zápis úlovku (druh stačí napsat česky) |
| `akce` / `vytvorit_akci` | akce a události, založení nové |
| `zarizeni` | posedy, kazatelny, krmelce… a lovecké úseky |
| `rezervace` / `zarezervovat` / `zrusit_rezervaci` | rezervace zařízení a úseků; před zápisem ověří, jestli je volno |
| `brigady` / `zapsat_brigadu` | brigádnické hodiny |
| `ihonitba_cist` | jakékoli další čtení z API (plán lovu, pokladna, psi, plomby, dokumenty, povolenky, výkazy…) |
| `ihonitba_zmenit` | jakýkoli další zápis, úprava nebo smazání přes API |

## Jak to funguje

```
Claude (web / mobil)  ──OAuth + MCP──>  Cloudflare Worker (tento kód)  ──REST──>  api.ihonitba.cz
```

- Při připojení konektoru se otevře přihlašovací stránka konektoru. Zadáš e-mail a heslo do iHonitby, konektor se jimi jednou přihlásí do iHonitby a **heslo neukládá**. Uloží si jen přihlašovací token iHonitby (v Cloudflare KV ve tvém účtu) a ten sám obnovuje.
- Každý člen honitby se může připojit svým vlastním účtem a vidí jen to, co vidí v iHonitbě. Seznam povolených e-mailů jde omezit proměnnou `ALLOWED_EMAILS` ve `wrangler.jsonc`.
- iHonitba nemá veřejně popsané API. Konektor volá stejné API jako jejich webová aplikace, takže když iHonitba API změní, může být potřeba konektor upravit.

## Zprovoznění (jednou, asi 10 minut)

### 1. Cloudflare (zdarma)

1. Založ si účet na [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) a otevři **Workers & Pages**. Tím se ti založí adresa `<něco>.workers.dev`.
2. Vpravo na stránce Workers & Pages zkopíruj **Account ID**.
3. **My Profile → API Tokens → Create Token → šablona „Edit Cloudflare Workers“** → Continue → Create Token. Token zkopíruj.

### 2. GitHub

V tomto repozitáři: **Settings → Secrets and variables → Actions → New repository secret** a přidej dva:

- `CLOUDFLARE_API_TOKEN` = token z kroku 1.3
- `CLOUDFLARE_ACCOUNT_ID` = Account ID z kroku 1.2

Pak **Actions → „Nasadit konektor iHonitba pro Clauda“ → Run workflow** (nebo se spustí samo po sloučení změn do `main`). Na konci výpisu kroku *Nasazení* je adresa, např. `https://ihonitba-mcp.tvuj-ucet.workers.dev`.

### 3. Claude

1. Na [claude.ai](https://claude.ai) otevři **Nastavení → Konektory → Přidat vlastní konektor**.
2. Název `iHonitba`, URL `https://ihonitba-mcp.tvuj-ucet.workers.dev/mcp` (adresa z kroku 2 + `/mcp`).
3. Klikni **Připojit**, otevře se přihlašovací stránka konektoru, zadej e-mail a heslo do iHonitby.

Konektor se sám objeví i v mobilní aplikaci Claude (stejný účet). V konverzaci ho případně zapneš přes ikonu nástrojů / „+“.

Používáte-li Claude v týmovém nebo firemním plánu, přidává vlastní konektory vlastník organizace v nastavení organizace; členové se pak jen připojí.

## Nastavení (`wrangler.jsonc`, sekce `vars`)

- `ALLOWED_EMAILS` – e-maily oddělené čárkou, které se smí připojit (prázdné = kdokoli s účtem v iHonitbě).
- `DEFAULT_HONITBA` – název nebo id honitby, se kterou se pracuje, když má účet víc honiteb.

## Vývoj a testy

```bash
cd mcp-ihonitba
npm install
node test/fake-api.mjs &                     # falešné API iHonitby s testovacími daty
npx wrangler dev -c test/wrangler.test.jsonc # konektor na http://127.0.0.1:8787
node test/oauth-flow.mjs http://127.0.0.1:8787 jan@example.com dobre
```

`test/oauth-flow.mjs` projde připojení stejně jako Claude (registrace klienta, PKCE, přihlášení, token) a zavolá nástroje; které, určuje proměnná `CALLS`, např. `CALLS='[["ulovky",{"rok":2026}]]'`.

## Soubory

- `src/index.js` – OAuth server a přihlašovací stránka (knihovna `@cloudflare/workers-oauth-provider`)
- `src/mcp.js` – MCP endpoint `/mcp` (Streamable HTTP, JSON odpovědi)
- `src/tools.js` – nástroje
- `src/ihonitba.js` – klient API iHonitby (přihlášení, obnova tokenu, filtry, multipart)
- `../.github/workflows/mcp-ihonitba.yml` – nasazení na Cloudflare
