// The report that compares a website with its competitors.
import { $, h, tone, points, minutes, rankLabel, longDate, copy, toast, loadScript } from './dom.js';
import { reportHead, layout, section, meter, table, fixList, checkRow, sortChecks } from './parts.js';
import { agentSection } from './agent.js';
import { sinceSection } from './since.js';

const positionText = (s) => (s.yourPosition ? `You appear at number ${s.yourPosition} on Google` : `You are not in the top ${s.resultsChecked || 20} Google results`);

function verdict(c) {
  const me = c.ranking.find((s) => s.index === 0);
  const top = c.ranking[0];
  if (me.rank === 1 && !me.tie) return `You lead this group. ${c.weaknesses.length ? 'A few competitors still do some things better; they are listed below.' : 'No competitor beats you on anything we checked.'}`;
  if (me.rank === 1) return 'You are level with the leaders. The fixes below would put you clearly ahead.';
  return `${top.name} leads with ${Math.round(top.score)}. You are ${Math.round(top.score - me.score)} points behind, and every point of that gap comes from something you can fix.`;
}

function whatsappText(data) {
  const c = data.comparison;
  const me = c.ranking.find((s) => s.index === 0);
  const top = c.fixes.slice(0, 3);
  return [
    `I compared ${me.name} with ${c.siteCount - 1} competitor website${c.siteCount > 2 ? 's' : ''}: it ranks ${rankLabel(me)} of ${c.siteCount}.`, '',
    ...c.ranking.map((s) => `${rankLabel(s)} ${s.name}: ${Math.round(s.score)}`), '',
    top.length ? 'Top fixes to move up:' : '', ...top.map((f, i) => `${i + 1}. ${f.title}`), '',
    `Full comparison: ${location.href}`,
  ].filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n');
}

let pdfLibs = null;
async function downloadPdf(data, btn) {
  btn.disabled = true;
  btn.textContent = 'Preparing PDF…';
  try {
    pdfLibs ||= loadScript('/vendor/jspdf.umd.min.js').then(() => loadScript('/pdf.js'));
    await pdfLibs;
    window.buildLeadLeakPdf(window.jspdf.jsPDF, data).save(`leadleak-${data.comparison.sites[0].host}.pdf`);
  } catch (e) {
    console.error(e);
    pdfLibs = null;
    toast('Could not create the PDF. Please try again.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Download PDF';
  }
}

const col = (text, cls) => h('th', { scope: 'col', class: cls, text });
const siteCell = (s) => h('th', { scope: 'row' }, s.name, s.index === 0 ? h('span', { class: 'you-mark', text: ' (you)' }) : null, s.name === s.host ? null : h('small', { text: s.host }));

function ranking(c) {
  return table('ranking', 'Ranking', [col('Rank', 'tight'), col('Website'), col('', 'meter-cell'), col('Score', 'num')],
    c.ranking.map((s) => h('tr', { class: s.index === 0 ? 'you' : '' },
      h('td', { class: 'tight', text: rankLabel(s) }), siteCell(s), h('td', { class: 'meter-cell' }, meter(s.score)), h('td', { class: 'num', text: String(Math.round(s.score)) }))));
}

function google(data) {
  const s = data.search;
  const compared = new Set(data.comparison.sites.map((x) => x.host));
  return table('serp', 'Google results', [col('No.', 'tight'), col('Website'), col('In this report', 'num')],
    s.candidates.map((c) => h('tr', {}, h('td', { class: 'tight', text: String(c.position) }), h('th', { scope: 'row' }, c.host, h('small', { text: c.title })),
      h('td', { class: `num ${compared.has(c.host) ? 'good' : 'unknown'}`, text: compared.has(c.host) ? 'Compared' : 'Not compared' }))));
}

function haveLists(c) {
  const list = (title, cls, items, empty, verb) => h('div', {}, h('h4', { class: cls, text: title }),
    items.length ? h('ul', {}, items.map((i) => h('li', {}, h('b', { text: i.label }), h('span', { text: `${verb} ${i.names.join(', ')}` })))) : h('p', { class: 'aside', text: empty }));
  return h('div', { class: 'pair' },
    list('They have it, you don’t', 'bad', c.theyHave, 'Nothing found that competitors have and you don’t.', 'On'),
    list('You have it, they don’t', 'good', c.youHave, 'Nothing found that only you have.', 'Missing on'));
}

// You first, so your column is visible without scrolling on a phone; competitors follow by rank.
const youFirst = (c) => [0, ...c.ranking.map((s) => s.index).filter((i) => i !== 0)];

function matrix(c) {
  const order = youFirst(c);
  const mark = { yes: ['✓', 'Yes', 'good'], no: ['✕', 'No', 'bad'], unknown: ['?', 'Could not check', 'unknown'] };
  return table('matrix', 'What each website offers',
    [col('Feature'), ...order.map((i) => col(i === 0 ? 'You' : c.sites[i].name, i === 0 ? 'col-you' : ''))],
    c.features.map((f) => {
      const missing = f.values[0] === 'no' && f.values.slice(1).includes('yes');
      return h('tr', { class: missing ? 'missing' : '' },
        h('th', { scope: 'row' }, f.label, missing ? h('small', { text: 'Competitors have this' }) : null),
        order.map((i) => { const [sym, label, cls] = mark[f.values[i]]; return h('td', { class: i === 0 ? 'col-you' : '' }, h('span', { class: `mark ${cls}`, 'aria-hidden': 'true', text: sym }), h('span', { class: 'sr-only', text: label })); }));
    }));
}

function areas(c) {
  const order = youFirst(c);
  return table('matrix', 'Scores by area',
    [col('Area'), ...order.map((i) => col(i === 0 ? 'You' : c.sites[i].name, i === 0 ? 'col-you' : ''))],
    c.categories.filter((k) => k.checks > 0).map((k) => h('tr', {}, h('th', { scope: 'row', text: k.title }),
      order.map((i) => h('td', { class: i === 0 ? 'col-you' : '' }, h('span', { class: `mark ${tone(k.scores[i])}`, text: String(Math.round(k.scores[i])) }))))));
}

function gaps(c) {
  return [...c.gaps].reverse().flatMap((g) => {
    const rest = g.ahead.slice(5).reduce((a, x) => a + x.points, 0);
    return [
      h('h4', { class: 'sub', text: `${g.name} is ${points(g.total)} points ahead` }),
      h('ul', { class: 'gap-list' }, g.ahead.slice(0, 5).map((x) => h('li', {}, h('span', { text: `They: ${x.title}. You: ${x.clientTitle}.` }), h('b', { text: `+${points(x.points)}` })))),
      rest > 0 ? h('p', { class: 'aside', text: `Smaller differences: +${points(rest)}` }) : null,
      g.behind.length ? h('p', { class: 'aside good', text: `Where you beat them (${points(-g.behind.reduce((a, x) => a + x.points, 0))} points): ${g.behind.slice(0, 3).map((x) => x.clientTitle).join('; ')}.` }) : null,
    ];
  });
}

function paths(c) {
  return [c.paths.next, c.paths.leader].filter(Boolean).flatMap((p, i) => [
    h('h4', { class: 'sub', text: p.reachable
      ? `${i === 1 ? 'To lead the group, pass' : 'To pass'} ${p.name}: ${p.fixes.length} fix${p.fixes.length === 1 ? '' : 'es'}, about ${minutes(p.minutes)}`
      : `Passing ${p.name} takes more than the fixes we can see` }),
    p.reachable ? null : h('p', { class: 'aside', text: `Fixing everything we checked still leaves you behind ${p.name}. The rest of the difference is in things we did not measure.` }),
    h('ul', { class: 'gap-list' }, p.fixes.map((f) => h('li', {}, h('span', { text: f.title }), h('b', { text: `+${points(f.gain)}` })))),
  ]);
}

function everyCheck(data) {
  return data.comparison.ranking.map((s) => {
    const r = data.reports[s.index];
    const issues = r.checks.filter((x) => x.status !== 'pass').length;
    return h('details', { class: 'site-detail' },
      h('summary', {}, s.index === 0 ? `${s.name} (you)` : s.name, h('span', { text: `${issues} to fix, ${r.checks.length - issues} OK` })),
      h('div', { class: 'checks' }, sortChecks(r.checks).map(checkRow)));
  });
}

export function renderComparison(data) {
  const c = data.comparison;
  const me = c.ranking.find((s) => s.index === 0);
  const s = data.search;
  const notes = [`Ranked on the ${c.method.basisChecks} checks we could measure on every website. Scores within ${c.method.tiePoints} points share a rank (=).`];
  if (c.method.provisional) notes.push('Provisional: one or more websites hid much of their content, so fewer checks could be compared.');
  if (data.searchProblem) notes.push(data.searchProblem);
  data.failed.forEach((f) => notes.push(`Not included: ${f.input}. ${f.error}`));

  const head = reportHead({
    kind: 'Competitor report',
    title: me.host,
    meta: `${s ? `Search: “${s.query}” · ` : ''}${longDate(data.comparedAt)}`,
    actions: [
      h('a', { class: 'btn primary', href: '#p-agent', text: 'Fix it for me' }),
      h('button', { class: 'btn', type: 'button', text: 'Download PDF', onclick: (e) => downloadPdf(data, e.currentTarget) }),
      h('a', { class: 'btn', href: 'https://wa.me/?text=' + encodeURIComponent(whatsappText(data)), target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
      h('button', { class: 'btn', type: 'button', text: 'Copy link', onclick: () => copy(location.href, 'Link copied') }),
    ],
    figures: [
      { label: 'Your rank', value: rankLabel(me), unit: `of ${c.siteCount}` },
      { label: 'Your score', value: String(Math.round(me.score)), unit: '/ 100', tone: tone(me.score) },
      s ? { label: 'Your place on Google today', value: s.yourPosition ? `#${s.yourPosition}` : 'None', unit: s.yourPosition ? '' : `in top ${s.resultsChecked}` }
        : { label: 'Websites compared', value: String(c.siteCount) },
      { label: 'Things to fix', value: String(c.fixes.length), tone: c.fixes.length ? 'warn' : 'good' },
    ],
    verdict: `${verdict(c)}${s ? ` ${positionText(s)} for “${s.query}”.` : ''}`,
    notes,
  });

  const groups = [
    { id: 'results', title: 'Your results', items: [['since', 'Since last check'], ['ranking', 'Ranking'], ['missing', 'What you are missing'], ['offers', 'Side by side']] },
    { id: 'fixes', title: 'Fix list', items: [['fixes', 'Fix list']] },
    { id: 'agent', title: 'Fix it for me', items: [['fixit', 'Fix it for me']] },
    { id: 'details', title: 'Details', items: [['why', 'Why they lead'], ['google', 'Google results'], ['details', 'All findings']] },
  ];

  $('#report').replaceChildren(...layout(head, groups, [
    sinceSection(data),
    section('ranking', 'Ranking', 'Every website scored on the same checks.', ranking(c)),
    section('missing', 'What you are missing', 'And what you have that others don’t.', haveLists(c)),
    section('offers', 'Side by side', '✓ yes · ✕ no · ? we could not check it.', matrix(c), h('h4', { class: 'sub', text: 'Score by area' }), areas(c)),
    section('fixes', 'Fix list', 'Ordered by points gained for the time it takes.',
      c.fixes.length ? fixList(c.fixes.map((f) => ({ title: f.title, text: f.fix, value: `+${points(f.gain)} points`,
        note: `about ${minutes(f.minutes)}${f.competitorsPassing ? ` · ${f.competitorsPassing} do${f.competitorsPassing > 1 ? '' : 'es'} better` : ''}` })))
        : h('p', { class: 'empty', text: 'Nothing left to fix on the checks we compared.' })),
    agentSection(data),
    section('why', 'Why they lead', c.gaps.length ? 'The points add up to the whole gap. Assumes competitors do not change their websites.' : null,
      c.gaps.length ? [gaps(c), paths(c)] : h('p', { class: 'empty', text: 'No website is clearly ahead of you.' })),
    s ? section('google', 'Google results', 'Directories, social networks, marketplaces and news sites are left out. Results differ by place and by the hour.', google(data)) : null,
    section('details', 'All findings', 'Everything here was seen on the public pages. No visitor or sales figures are guessed.', everyCheck(data)),
  ]));
}
