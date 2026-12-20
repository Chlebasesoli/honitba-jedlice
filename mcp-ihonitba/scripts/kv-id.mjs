// Přečte výstup `wrangler kv namespace list` ze stdin a vypíše id úložiště se zadaným názvem.
const title = process.argv[2];
let s = '';
process.stdin.on('data', (d) => (s += d)).on('end', () => {
  const i = s.search(/\[\s*(\{|\])/);
  const list = i >= 0 ? JSON.parse(s.slice(i)) : [];
  const hit = list.find((x) => x.title === title);
  process.stdout.write(hit ? hit.id : '');
});
