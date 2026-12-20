// Lexikon pro honitbu Jedlice – témata, doby lovu, roční kalendář.
// Nové téma = nový objekt v poli TEMATA. V textu lze použít značky, které mapa doplní podle honitby:
//   {louky} největší louky v honitbě, {kazatelny} počet a názvy kazatelen a posedů, {krmeni} krmelce/slaniště/vnadiště,
//   {vychod} {zapad} {soumrak} {svitani} dnešní časy, {mesic} dnešní měsíc.
// Doby lovu podle vyhlášky č. 245/2002 Sb. – před lovem vždy ověřte platné znění a plán mysliveckého hospodaření.

export const DOBY = [
  // [klíč, název, druh, od (MM-DD), do (MM-DD) – přes Nový rok je od > do]
  ['cerna', 'Prase divoké (všechny kategorie)', 'cerna', '01-01', '12-31'],
  ['srnec', 'Srnec', 'srnci', '05-16', '09-30'],
  ['srna', 'Srna a srnče', 'srnci', '09-01', '12-31'],
  ['jelen', 'Jelen, laň, kolouch', 'vysoka', '08-01', '01-15'],
  ['liska', 'Liška obecná', 'drobna', '01-01', '12-31'],
  ['jezevec', 'Jezevec lesní', 'drobna', '09-01', '11-30'],
];

// co se v honitbě děje v jednotlivých měsících (Novohradské hory, 600–850 m n. m.)
export const MESICE = [
  { n: 'Leden', t: 'Zima. Černá zvěř dochrucuje, zvěř drží u krmelců a v hustinách. Do 15. 1. lze lovit jelení zvěř. Na sněhu se dobře obeznávají stopy a hodí se k naháňkám na černou.' },
  { n: 'Únor', t: 'Období nouze a klidu. Krmit pravidelně, zbytečně nerušit. Lov černé (lončáci, selata) pokračuje – za sněhu a měsíce na čekaných u krmných a vnadišť.' },
  { n: 'Březen', t: 'Sčítání zvěře, údržba zařízení, opravy kazatelen před sezonou. Zvěř začíná chodit na první zelené louky. Bachyně metají selata – pozor na vodicí bachyně.' },
  { n: 'Duben', t: 'Srnci vytloukají paroží, zvěř se po zimě pase na loukách a pasekách. Dobrá doba obeznat srnce na loukách ráno a večer. Kontrola a čištění napajedel a slanisek.' },
  { n: 'Květen', t: 'Srny kladou srnčata (hlavně konec května a červen). Před sečí luk vyhánět a hledat srnčata (dron, psi, plašiče). Od 16. 5. odstřel srnců podle plánu – nejprve slabší a průběrné kusy.' },
  { n: 'Červen', t: 'Laně kladou kolouchy, klid v lesích. Černá chodí do obilí v mléčné zralosti – čekaná na okrajích polí. Krátké noci: večerní čekaná až do tmy kolem 21:30–22:00.' },
  { n: 'Červenec', t: 'Srnčí říje (zhruba od 20. 7. do 10. 8.). Vábení srnce na vábničku, nejlépe za teplých bezvětrných dnů dopoledne a odpoledne. Černá v obilí a v ovsu.' },
  { n: 'Srpen', t: 'Od 1. 8. lov jelení zvěře. Žně – černá přechází do kukuřice. Dozvuky srnčí říje. Večerní čekané na okrajích luk a strnišť.' },
  { n: 'Září', t: 'Jelení říje – v Novohradských horách vrcholí zhruba ve druhé polovině září a začátkem října. Troubení ráno a večer, vábení na troubu. Od 1. 9. lov srn a srnčat. Do 30. 9. lze lovit srnce.' },
  { n: 'Říjen', t: 'Doznívá říje, zvěř se vrací do běžného rytmu a krmí se na podzim (buky, duby, louky). Začínají společné lovy. Příprava krmelců a zásob na zimu.' },
  { n: 'Listopad', t: 'Hony a naháňky. Černá začíná chrutit – kňouři putují za bachyněmi a chodí i přes den. Do 30. 11. lov jezevce. Začátek přikrmování podle počasí.' },
  { n: 'Prosinec', t: 'Chrutí černé vrcholí, naháňky. Do 31. 12. lov srn a srnčat. Za sněhu a jasného měsíce čekané na černou u krmných míst. Zvěř drží v závětří a hustinách.' },
];

export const TEMATA = [
  { id: 'cerna', ico: '🐗', n: 'Černá zvěř', sec: [
    { h: 'Doba lovu', b: 'Prase divoké lze lovit celoročně, všechny kategorie. <b>Vodicí bachyni nestřílejte</b> – selata bez ní hynou a tlupa se rozpadá. Přednostně lovte selata a lončáky.' },
    { h: 'Kdy chodí', b: 'Je aktivní hlavně v noci. Z houštin vychází za tmy, obvykle 1–3 hodiny po soumraku (dnes soumrak {soumrak}), a do lože se vrací před svítáním. Za tmavých nocí vychází dřív, za jasného měsíce opatrněji a později. V době chrutí (listopad–leden) chodí kňouři i za dne.' },
    { h: 'Kde ji hledat v Jedlici', b: 'Přes den leží v hustinách, mlazinách a na zarostlých pasekách, nejraději v závětří a poblíž vody. V noci vychází na louky ({louky}) a pole na okrajích honitby, rytí je vidět na vlhkých loukách a u potoků. Mezi lesem a polem chodí stále stejnými chodníky – hledejte vyšlapané průchody v okrajích.' },
    { h: 'Jak na čekanou', b: '<ul><li>Na místo choďte za světla a proti větru – černá má výborný nos a pach z vaší stopy cítí ještě hodiny.</li><li>Sedněte si tak, aby vítr foukal od míst, kam černá vychází, k vám („Kam dnes sednout“ výše).</li><li>Nejlepší je jasná noc s měsícem nad obzorem a lehký stálý vítr. Při bezvětří rozhoduje termika: večer pach stéká dolů do údolí.</li><li>Zvěř vychází obvykle nejdřív na kraj a chvíli jistí – nechte ji vyjít celou na volnou plochu.</li><li>Střílejte jen na jistou ránu na komoru. Noční techniku používejte jen tak, jak ji dovoluje platná legislativa.</li></ul>' },
    { h: 'Podle počasí', b: 'Po dešti a při oblevě černá hodně rytí na loukách. V silném mrazu a za vysokého sněhu chodí méně a kratší dobu, nejvíc ke krmným místům ({krmeni}). Při silném větru zůstává v hustinách.' },
  ] },
  { id: 'srnci', ico: '🦌', n: 'Srnčí', sec: [
    { h: 'Doba lovu', b: 'Srnec od 16. 5. do 30. 9., srna a srnče od 1. 9. do 31. 12. Lovte podle plánu – nejprve slabé a průběrné kusy, srnčata před srnami.' },
    { h: 'Kdy chodí', b: 'Srnčí se pase v krátkých cyklech po celý den (zhruba 8–11× denně). Na volné plochy vychází nejvíc ráno za svítání (dnes {svitani}–{vychod}) a večer před západem slunce (dnes {zapad}) až do soumraku. Za klidných dní chodí i dopoledne.' },
    { h: 'Kde ho hledat v Jedlici', b: 'Okraje luk a pasek, kraje mlazin, světliny a průseky. Rádo stojí v místech, kde les přechází v louku ({louky}). Je teritoriální – srnce obvykle najdete opakovaně ve stejném okrsku.' },
    { h: 'Říje a vábení', b: 'Srnčí říje je zhruba od 20. 7. do 10. 8. Srnce lze přivábit pištěním srny (vábnička): sedněte s dobrým výhledem, vábte potichu a s přestávkami 10–20 minut. Nejlépe jde za teplých bezvětrných dnů dopoledne a odpoledne.' },
    { h: 'Jak na čekanou a šoulačku', b: '<ul><li>Na kazatelnu buďte aspoň 30 minut před svítáním nebo 1–1,5 hodiny před západem slunce.</li><li>Srnčí má dobrý nos i zrak – sedět v klidu a ve stínu, vítr od louky k vám.</li><li>Šoulačka: pomalu po okrajích a průsecích proti větru, nejlépe ve slabém dešti nebo po něm, kdy jsou kroky tiché.</li><li>Na jaře před sečí luk pomozte zachránit srnčata – louky projít nebo prohledat dronem.</li></ul>' },
  ] },
  { id: 'vysoka', ico: '🫎', n: 'Jelení (vysoká)', sec: [
    { h: 'Doba lovu', b: 'Jelen, laň a kolouch od 1. 8. do 15. 1. Lovte podle plánu – laně a kolouchy přednostně, kolouch před laní.' },
    { h: 'Kdy chodí', b: 'Jelení zvěř je nejaktivnější v noci. Na louky vychází za soumraku a ráno se stahuje do lesa za svítání. Je velmi opatrná – kde ji ruší, chodí jen za tmy. Za jasného měsíce se pase hlavně v noci.' },
    { h: 'Kde ji hledat v Jedlici', b: 'Ve dne v klidných, hůře přístupných částech lesa, v mlazinách a ve stráních. V noci na velkých loukách a pasekách ({louky}). Mezi klidovými místy a pastvou chodí stálými přechody – vyšlapané stezky a ohryz je prozradí.' },
    { h: 'Říje', b: 'Jelení říje vrcholí v Novohradských horách zhruba ve druhé polovině září a začátkem října. Jeleni troubí hlavně za šera ráno a večer a v noci, za chladných jasných nocí víc. Vábení na troubu: odpovídejte kratšími tóny, nepřehánějte to a vždy počítejte s větrem – jelen obchází vábníka po větru.' },
    { h: 'Jak se chovat', b: '<ul><li>Zbytečně nerušit klidové oblasti – jelení zvěř rychle změní zvyky a začne chodit jen v noci.</li><li>Na čekanou přicházet nejdéle 1,5 hodiny před soumrakem a odcházet potichu, až zvěř odejde.</li><li>Vítr hlídejte víc než u srnčího – jelení zvěř navětří člověka na stovky metrů.</li></ul>' },
  ] },
  { id: 'vitr', ico: '🌬️', n: 'Vítr a pach', sec: [
    { h: 'Základní pravidlo', b: 'Zvěř vás pozná hlavně nosem. Vítr musí foukat <b>od míst, kam zvěř chodí, k vám</b>. Na místo přicházejte tak, aby váš pach nenesl vítr přes louku ani přes chodníky zvěře.' },
    { h: 'Vítr u země', b: 'Předpověď udává vítr 10 m nad zemí. Na louce u země bývá zhruba o třetinu slabší, v lese jen asi třetinový a za stěnou lesa až do vzdálenosti asi desetinásobku výšky stromů je závětří. Mapa to přepočítává pro každé zařízení („Vítr tady“ v detailu).' },
    { h: 'Termika', b: 'Za bezvětří rozhoduje teplota. Večer chladne vzduch u země a pach stéká svahem dolů do údolí a podél potoků. Ráno po východu slunce se ohřívá a pach stoupá do svahu. Večer proto seďte níž než místa, kam zvěř chodí, ráno spíš výš.' },
    { h: 'Stáčení větru', b: 'V údolích se vítr stáčí podél údolí, na okrajích lesa víří a za kopci se láme. Kontrolujte ho na místě – stačí trocha popela, prachu nebo tenká nit na kazatelně.' },
  ] },
  { id: 'mesic', ico: '🌙', n: 'Měsíc a noc', sec: [
    { h: 'Jak měsíc ovlivňuje zvěř', b: 'Za jasného měsíce se černá i jelení zvěř pase hlavně v noci a déle. Večer pak vychází později, ráno se stahuje dřív. Za tmavých nocí (nov, zataženo) vychází zvěř už za soumraku.' },
    { h: 'Noční čekaná na černou', b: 'Nejlepší je měsíc vysoko nad obzorem, slabá oblačnost a sníh nebo posečená louka – je vidět kontrast. Dnes: {mesic}. Kolik světla bude po hodinách, ukazuje Myslivecké počasí.' },
    { h: 'Bezpečnost v noci', b: 'Střílejte jen tehdy, když jasně poznáte zvěř i to, co je za ní. Mějte nabitý telefon a dejte vědět, kde sedíte.' },
  ] },
  { id: 'eticka', ico: '🤝', n: 'Bezpečnost a etika', sec: [
    { h: 'Bezpečnost', b: '<ul><li>Zbraň nabíjejte až na kazatelně a vybíjejte před sestupem.</li><li>Před kazatelnou zkontrolujte žebřík a podlahu – opravy zapište do mapy (stav zařízení).</li><li>Střílejte jen s bezpečným zábřežím a nikdy ne po horizontu.</li><li>Při naháňkách reflexní oblečení a přesná stanoviště.</li></ul>' },
    { h: 'Po výstřelu', b: 'Počkejte 10–15 minut, zapamatujte si nástřel a směr útěku. Vyhledejte znaky (barva, srst, kost). Při nejistotě volejte dosledovačku – nedohledaný kus je ztráta i chyba.' },
    { h: 'Ohleduplnost', b: 'Nerušit zvěř v době kladení a v zimě. Zbytečně nejezdit autem po lesních cestách. Návštěvníkům lesa vysvětlit, nehádat se.' },
  ] },
];
