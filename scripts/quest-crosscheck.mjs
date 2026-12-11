// Cross-checks tarkov.dev quest data against the EFT wiki and lists gaps.
//
//   node scripts/quest-crosscheck.mjs [pve|regular] > quest-report.md
//
// It can't judge which side is right. It lists where they disagree so a
// person can look: trader, maps, loyalty level, XP, objective count, quests
// whose objectives have no map position on tarkov.dev, and quests with no
// wiki page. Uses 1 request per 50 quests on the wiki (batched wikitext).
// The function body is plain JS with only fetch, so it also runs pasted into
// a browser console.

export async function crosscheck(mode = 'pve', log = () => {}) {
  const JSON_BASE = 'https://json.tarkov.dev';
  const WIKI_API = 'https://escapefromtarkov.fandom.com/api.php';
  const getJson = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    return r.json();
  };
  const [tasksRaw, tasksEn, mapsRaw, mapsEn, tradersEn] = await Promise.all(
    ['tasks', 'tasks_en', 'maps', 'maps_en', 'traders_en'].map((f) => getJson(`${JSON_BASE}/${mode}/${f}`)),
  );
  const tr = (d, k) => d.data?.[k] ?? k;
  const mapName = Object.fromEntries(
    Object.values(mapsRaw.data.maps).map((m) => [m.id, tr(mapsEn, m.name)]),
  );
  const tasks = Object.values(tasksRaw.data.tasks);
  // Map variants count as their base map (Night Factory = Factory, etc).
  const norm = (s) =>
    String(s ?? '')
      .toLowerCase()
      .replace(/ 21\+$| \(dark\)$| tutorial$/, '')
      .replace(/^night /, '')
      .replace(/^the /, '')
      .replace(/\b(the )?lab(s|oratory)?\b/, 'lab')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  const titleOf = (t) => {
    const m = /\/wiki\/([^?#]+)/.exec(t.wikiLink ?? '');
    return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : null;
  };

  // Fetch wikitext in batches of 50 titles, following redirects.
  const wikitext = new Map();
  const titles = [...new Set(tasks.map(titleOf).filter(Boolean))];
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const url = `${WIKI_API}?action=query&prop=revisions&rvprop=content&rvslots=main&format=json&formatversion=2&redirects=1&origin=*&titles=${encodeURIComponent(batch.join('|'))}`;
    const q = (await getJson(url)).query ?? {};
    const alias = new Map();
    for (const n of q.normalized ?? []) alias.set(n.to, n.from);
    for (const r of q.redirects ?? []) alias.set(r.to, alias.get(r.from) ?? r.from);
    for (const p of q.pages ?? []) {
      const content = p.revisions?.[0]?.slots?.main?.content;
      if (!content) continue;
      let key = p.title;
      wikitext.set(key, content);
      while (alias.has(key)) {
        key = alias.get(key);
        wikitext.set(key, content);
      }
    }
    log(`wiki ${Math.min(i + 50, titles.length)}/${titles.length}`);
  }

  const field = (wt, name) => {
    const m = new RegExp(`\\|\\s*${name}\\s*=([^\\n]*)`, 'i').exec(wt);
    return m ? m[1].trim() : '';
  };
  const links = (s) => [...s.matchAll(/\[\[([^\]|#]+)/g)].map((m) => m[1].trim());
  const section = (wt, name) => {
    const m = new RegExp(`==\\s*${name}\\s*==([\\s\\S]*?)(?=\\n==[^=]|$)`, 'i').exec(wt);
    return m ? m[1] : '';
  };

  const NEEDS_SPOT = new Set(['visit', 'mark', 'findQuestItem', 'plantItem', 'plantQuestItem', 'useItem']);
  const out = { mode, total: tasks.length, noWiki: [], trader: [], maps: [], loyalty: [], xp: [], objectives: [], noMarkers: [] };

  for (const t of tasks) {
    const name = tr(tasksEn, t.name);
    const trader = tradersEn.data?.[`${t.trader} Nickname`] ?? t.trader;
    const devMaps = new Set(
      [t.map, ...t.objectives.flatMap((o) => o.maps ?? [])].filter(Boolean).map((id) => mapName[id] ?? id),
    );

    // Objectives that point at a place but have no position to draw.
    const missing = t.objectives.filter(
      (o) =>
        NEEDS_SPOT.has(o.type) &&
        (o.maps ?? []).length &&
        !(o.zones ?? []).some((z) => z.position) &&
        !(o.possibleLocations ?? []).some((l) => l.positions?.length),
    );
    if (missing.length) {
      out.noMarkers.push({ name, trader, maps: [...devMaps], objectives: missing.map((o) => tr(tasksEn, o.description)) });
    }

    const title = titleOf(t);
    const wt = title && wikitext.get(title);
    if (!wt) {
      out.noWiki.push({ name, trader, link: t.wikiLink });
      continue;
    }
    const givenBy = links(field(wt, 'given by'))[0] ?? field(wt, 'given by');
    if (givenBy && norm(givenBy) !== norm(trader)) out.trader.push({ name, dev: trader, wiki: givenBy });

    const wikiMaps = links(field(wt, 'location')).filter((m) => !/^any$/i.test(m));
    const dn = new Set([...devMaps].map(norm));
    const wn = new Set(wikiMaps.map(norm));
    const onlyWiki = wikiMaps.filter((m) => !dn.has(norm(m)));
    const onlyDev = [...new Map([...devMaps].filter((m) => !wn.has(norm(m))).map((m) => [norm(m), m.replace(/ 21\+$| \(Dark\)$| Tutorial$/, '').replace(/^Night /, '')])).values()];
    if (wikiMaps.length && (onlyWiki.length || onlyDev.length)) out.maps.push({ name, onlyWiki, onlyDev });

    const ll = parseInt(field(wt, 'LL requirement'), 10);
    const devLL = (t.traderRequirements ?? []).find((r) => r.requirementType === 'level' && r.trader === t.trader)?.value ?? 1;
    if (!Number.isNaN(ll) && ll !== devLL) out.loyalty.push({ name, trader, dev: devLL, wiki: ll });

    const xp = /\+?([\d,]+)\s*\[\[EXP/i.exec(section(wt, 'Rewards'));
    const wikiXp = xp ? parseInt(xp[1].replace(/,/g, ''), 10) : NaN;
    if (!Number.isNaN(wikiXp) && wikiXp !== (t.experience ?? 0)) out.xp.push({ name, dev: t.experience, wiki: wikiXp });

    const wikiObj = (section(wt, 'Objectives').match(/^\*(?!\*)/gm) ?? []).length;
    const devObj = t.objectives.length;
    if (wikiObj && wikiObj !== devObj) out.objectives.push({ name, dev: devObj, wiki: wikiObj });
  }
  return out;
}

export function toMarkdown(r) {
  const lines = [`# Quest cross-check (${r.mode}): tarkov.dev vs EFT wiki`, '', `${r.total} quests checked.`, ''];
  const sec = (title, rows, fmt) => {
    lines.push(`## ${title} (${rows.length})`, '');
    for (const x of rows) lines.push(`- ${fmt(x)}`);
    lines.push('');
  };
  sec('Objectives with no map position on tarkov.dev', r.noMarkers, (x) => `**${x.name}** (${x.trader}, ${x.maps.join(', ')}): ${x.objectives.join(' / ')}`);
  sec('Map differs', r.maps, (x) => `**${x.name}**: wiki only ${x.onlyWiki.join(', ') || '-'}; tarkov.dev only ${x.onlyDev.join(', ') || '-'}`);
  sec('Loyalty level differs', r.loyalty, (x) => `**${x.name}** (${x.trader}): tarkov.dev LL${x.dev}, wiki LL${x.wiki}`);
  sec('Trader differs', r.trader, (x) => `**${x.name}**: tarkov.dev ${x.dev}, wiki ${x.wiki}`);
  sec('XP differs', r.xp, (x) => `**${x.name}**: tarkov.dev ${x.dev}, wiki ${x.wiki}`);
  sec('Objective count differs', r.objectives, (x) => `**${x.name}**: tarkov.dev ${x.dev}, wiki ${x.wiki}`);
  sec('No wiki page found', r.noWiki, (x) => `**${x.name}** (${x.trader}) ${x.link ?? ''}`);
  return lines.join('\n');
}

if (typeof process !== 'undefined' && process.argv[1]?.endsWith('quest-crosscheck.mjs')) {
  const mode = process.argv[2] ?? 'pve';
  crosscheck(mode, (m) => process.stderr.write(m + '\n')).then((r) => process.stdout.write(toMarkdown(r) + '\n'));
}
