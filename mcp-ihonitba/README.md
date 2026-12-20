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
- Připojit se smí jen e-maily ze seznamu `ALLOWED_EMAILS` (tajný klíč v GitHubu, viz níže). Každý člen se připojuje svým účtem a vidí jen to, co vidí v iHonitbě.
- iHonitba nemá veřejně popsané API. Konektor volá stejné API jako jejich webová aplikace, takže když iHonitba API změní, může být potřeba konektor upravit.

## Zprovoznění (jednou, asi 10 minut)

### 1. Cloudflare (zdarma)

1. Založ si účet na [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) a otevři **Workers & Pages**. Tím se ti založí adresa `<něco>.workers.dev`.
2. Vpravo na stránce Workers & Pages zkopíruj **Account ID**.
3. **My Profile → API Tokens → Create Token → šablona „Edit Cloudflare Workers“**. V části *Account Resources* nech jen svůj účet a v *Zone Resources* zvol jen „All zones from an account“ (nebo zóny úplně odeber, nejsou potřeba). Continue → Create Token. Token zkopíruj, ukáže se jen jednou.

### 2. GitHub

V tomto repozitáři: **Settings → Secrets and variables → Actions → New repository secret** a přidej dva:

- `CLOUDFLARE_API_TOKEN` = token z kroku 1.3
- `CLOUDFLARE_ACCOUNT_ID` = Account ID z kroku 1.2
- `ALLOWED_EMAILS` = e-maily do iHonitby, které se smí připojit, oddělené čárkou (např. tvůj a dalších členů). Bez něj se nepřipojí nikdo. Hodnota `*` pustí kohokoli s účtem v iHonitbě.

Seznam e-mailů je schválně v tajném klíči, ne v kódu: repozitář je veřejný.

Pak **Actions → „Nasadit konektor iHonitba pro Clauda“ → Run workflow** (nebo se spustí samo po sloučení změn do `main`). Na konci výpisu kroku *Nasazení* je adresa, např. `https://ihonitba-mcp.tvuj-ucet.workers.dev`.

### 3. Claude

1. Na [claude.ai](https://claude.ai) otevři **Nastavení → Konektory → Přidat vlastní konektor**.
2. Název `iHonitba`, URL `https://ihonitba-mcp.tvuj-ucet.workers.dev/mcp` (adresa z kroku 2 + `/mcp`).
3. Klikni **Připojit**, otevře se přihlašovací stránka konektoru, zadej e-mail a heslo do iHonitby.

Konektor se sám objeví i v mobilní aplikaci Claude (stejný účet). V konverzaci ho případně zapneš přes ikonu nástrojů / „+“.

Používáte-li Claude v týmovém nebo firemním plánu, přidává vlastní konektory vlastník organizace v nastavení organizace; členové se pak jen připojí.

## Nastavení (`wrangler.jsonc`, sekce `vars`)

- `DEFAULT_HONITBA` – název nebo id honitby, se kterou se pracuje, když má účet víc honiteb.
- `ALLOWED_REDIRECTS` – další adresy, kam se smí po přihlášení vrátit (jen když bys konektor připojoval z jiné aplikace než Claude).

## Bezpečnost

**Před čím je konektor chráněný**

- **Cizí lidé.** Přihlásit se smí jen e-maily z `ALLOWED_EMAILS`. U jiného e-mailu konektor do iHonitby vůbec nic nepošle a odpoví stejně jako u špatného hesla, takže nejde ani zjistit, které e-maily jsou povolené.
- **Zkoušení hesel.** Po 5 neúspěšných pokusech na jeden e-mail (nebo 20 z jedné IP adresy) se na 15 minut zablokuje další zkoušení.
- **Podvržený odkaz na přihlášení (phishing).** Přístup po přihlášení smí odejít jen zpět do Clauda (`claude.ai`, `claude.com`). Aplikaci s jinou návratovou adresou konektor nepustí ani k registraci, ani k přihlašovací stránce. Stránka se nedá vložit do cizího webu a formulář jde odeslat jen jednou, jen z prohlížeče, který ho otevřel, a do 10 minut.
- **Heslo.** Použije se jen při přihlášení a nikam se neukládá ani nevypisuje do logů.
- **Uložené přihlášení.** Token iHonitby leží v Cloudflare KV zašifrovaný (AES-256-GCM). Klíč k němu je jen uvnitř zašifrovaného připojení Clauda, takže ho bez platného přístupu z Clauda nepřečte ani nikdo s přístupem do Cloudflare účtu. Po odpojení konektoru se z něj stane nečitelný záznam, který do 200 dní sám zmizí.
- **Přístup Clauda.** Claude dostává přístupový token na 1 hodinu a obnovuje ho. Připojení, které se 60 dní nepoužije, vyprší a je potřeba se znovu přihlásit.
- **Komunikace.** Vše jde přes HTTPS. Požadavky s tvým tokenem smí jít jen na `api.ihonitba.cz`; cesty a id od Clauda se kontrolují, aby nešlo „utéct“ jinam.
- **Kód a nasazení.** V repozitáři nejsou žádná hesla ani klíče. Nasazuje se jen ze správné větve `main` a jen s tajnými klíči z GitHubu; cizí pull request je nedostane.

**Na co dát pozor**

- **Potvrzování zápisů.** Claude se má před zápisem ptát, ale nejspolehlivější je nechat to hlídat přímo Clauda: v **Nastavení → Konektory → iHonitba** nastav u nástrojů, které zapisují nebo mažou (`zapsat_…`, `vytvorit_akci`, `zarezervovat`, `zrusit_rezervaci`, `ihonitba_zmenit`), volbu **„Vždy se zeptat“**, a čtení nech povolené. Chrání to i před případem, kdy by se do dat v iHonitbě (třeba do poznámky) dostal text, který by se Clauda snažil navést k něčemu jinému.
- **Konektor má stejná práva jako tvůj účet v iHonitbě.** Co smíš ty, smí přes konektor i Claude.
- **Cloudflare a GitHub účet** si chraň dvoufázovým ověřením: kdo je ovládne, může konektor přepsat.
- **Odpojení:** v Claudovi konektor odpoj (Nastavení → Konektory). Úplné zrušení: v Cloudflare smaž Worker `ihonitba-mcp` a úložiště `ihonitba-mcp-OAUTH_KV`. Pokud by hrozilo zneužití účtu, změň si i heslo v iHonitbě.
- iHonitba nemá oficiální API pro třetí strany; konektor se chová jako jejich vlastní aplikace. Pokud by s tím chtěli něco mít, je to věc mezi vámi a provozovatelem iHonitby.

## Vývoj a testy

```bash
cd mcp-ihonitba
npm install
node test/fake-api.mjs &                     # falešné API iHonitby s testovacími daty
npx wrangler dev -c test/wrangler.test.jsonc # konektor na http://127.0.0.1:8787
node test/oauth-flow.mjs http://127.0.0.1:8787 jan@example.com dobre
```

`node test/security.mjs` ověří ochrany popsané v části Bezpečnost (cizí návratová adresa, nepovolený e-mail, zkoušení hesel, neplatný token, jednorázový formulář).

`test/oauth-flow.mjs` projde připojení stejně jako Claude (registrace klienta, PKCE, přihlášení, token) a zavolá nástroje; které, určuje proměnná `CALLS`, např. `CALLS='[["ulovky",{"rok":2026}]]'`.

## Soubory

- `src/index.js` – OAuth server a přihlašovací stránka (knihovna `@cloudflare/workers-oauth-provider`)
- `src/mcp.js` – MCP endpoint `/mcp` (Streamable HTTP, JSON odpovědi)
- `src/tools.js` – nástroje
- `src/ihonitba.js` – klient API iHonitby (přihlášení, obnova tokenu, filtry, multipart)
- `../.github/workflows/mcp-ihonitba.yml` – nasazení na Cloudflare
