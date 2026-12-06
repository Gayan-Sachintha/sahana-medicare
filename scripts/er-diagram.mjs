// Builds a Mermaid ER diagram from backend/prisma/schema.prisma.
// Usage: node scripts/er-diagram.mjs > docs/er-diagram.mmd
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../backend/prisma/schema.prisma', import.meta.url), 'utf8');
const models = [...src.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map(([, name, body]) => ({ name, body }));
const names = new Set(models.map((m) => m.name));
const enums = new Set([...src.matchAll(/^enum (\w+)/gm)].map((m) => m[1]));

const out = ['erDiagram'];
const rels = [];
for (const m of models) {
  const fields = [];
  for (const line of m.body.split('\n')) {
    const t = line.trim();
    if (!t || t.startsWith('//') || t.startsWith('@@')) continue;
    const [field, typeRaw] = t.split(/\s+/);
    const base = typeRaw.replace(/[?[\]]/g, '');
    const rel = t.match(/@relation\((?:"[^"]*",\s*)?fields:\s*\[(\w+)[^\]]*\]/);
    if (names.has(base)) {
      if (rel) {
        const unique = new RegExp(`^\\s*${rel[1]}\\s+\\S+.*@unique`, 'm').test(m.body);
        const optional = typeRaw.endsWith('?');
        rels.push(`  ${base} ${optional ? '|o' : '||'}--${unique ? 'o|' : 'o{'} ${m.name} : "${field}"`);
      }
      continue;
    }
    const type = enums.has(base) ? 'enum' : base;
    const keys = [t.includes('@id') ? 'PK' : '', /Id$/.test(field) && !t.includes('@id') ? 'FK' : '', t.includes('@unique') ? 'UK' : ''].filter(Boolean).join(',');
    fields.push(`    ${type} ${field}${keys ? ' ' + keys : ''}`);
  }
  out.push(`  ${m.name} {`, ...fields, '  }');
}
out.push(...rels);
console.log(out.join('\n'));
