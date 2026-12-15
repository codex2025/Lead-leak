// Builds the downloadable PDF report with jsPDF, in the same style as the site: white paper, black
// rules, one accent. Defines globalThis.buildLeadLeakPdf(jsPDF, data) so it runs in the browser and in tests.
(function () {
  const INK = [16, 20, 24], MUTED = [93, 102, 113], RULE = [221, 225, 230], ACCENT = [184, 60, 8], ACCENT_BG = [253, 241, 234];
  const GOOD = [13, 107, 56], MID = [138, 82, 0], BAD = [179, 38, 30];
  const W = 210, H = 297, M = 16, CW = W - M * 2;

  // The built-in PDF fonts cover Latin-1 only, so replace common symbols and drop the rest.
  const clean = (s) => String(s ?? '')
    .replace(/₹/g, 'Rs ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...')
    .replace(/→/g, '->').replace(/[^\x20-\x7E\xA0-\xFF]/g, '').replace(/\s+/g, ' ').trim();
  const colorFor = (v) => (v >= 75 ? GOOD : v >= 50 ? MID : BAD);
  const ordinal = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  const rankLabel = (s) => `${s.tie ? '=' : ''}${ordinal(s.rank)}`;
  const mins = (m) => (m < 60 ? `${m} min` : `${Math.round((m / 60) * 10) / 10} hr`);
  const pts = (x) => Math.round(x * 10) / 10;

  globalThis.buildLeadLeakPdf = function (jsPDF, data) {
    const c = data.comparison;
    const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
    let y = M;

    const font = (size, style = 'normal', color = INK) => { doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color); };
    const text = (s, x, yy, opts) => doc.text(clean(s), x, yy, opts);
    const fit = (s, width) => {
      let t = clean(s);
      if (doc.getTextWidth(t) <= width) return t;
      while (t.length > 1 && doc.getTextWidth(t + '...') > width) t = t.slice(0, -1);
      return t + '...';
    };
    const fill = (x, yy, w, h, color) => { doc.setFillColor(...color); doc.rect(x, yy, w, h, 'F'); };
    const rule = (yy, color = RULE, width = 0.2, x1 = M, x2 = W - M) => { doc.setDrawColor(...color); doc.setLineWidth(width); doc.line(x1, yy, x2, yy); };
    const newPage = () => { doc.addPage(); y = M + 2; };
    const need = (h) => { if (y + h > H - 18) newPage(); };
    const heading = (s, room = 30) => { need(room); y += 6; font(13, 'bold'); text(s, M, y + 4); rule(y + 7, INK, 0.5); y += 12; };
    const tick = (cx, cy, value) => {
      doc.setLineWidth(0.6);
      if (value === 'yes') { doc.setDrawColor(...GOOD); doc.line(cx - 1.8, cy, cx - 0.4, cy + 1.5); doc.line(cx - 0.4, cy + 1.5, cx + 2, cy - 1.5); }
      else if (value === 'no') { doc.setDrawColor(...BAD); doc.line(cx - 1.4, cy - 1.4, cx + 1.4, cy + 1.4); doc.line(cx + 1.4, cy - 1.4, cx - 1.4, cy + 1.4); }
      else { font(8, 'bold', MUTED); text('?', cx, cy + 1.1, { align: 'center' }); }
    };

    const order = [0, ...c.ranking.map((s) => s.index).filter((i) => i !== 0)]; // your column first
    const me = c.ranking.find((s) => s.index === 0);

    // ---------- title
    fill(M, y, CW, 2, INK);
    y += 9;
    font(10, 'bold'); text('LeadLeak', M, y);
    font(10, 'normal', MUTED); text('Competitor report', W - M, y, { align: 'right' });
    y += 13;
    font(24, 'bold'); doc.text(fit(c.sites[0].host, CW), M, y);
    y += 7;
    const when = new Date(data.comparedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    font(10, 'normal', MUTED); doc.text(fit(data.search ? `Search: "${data.search.query}"  |  ${when}` : when, CW), M, y);
    y += 6;
    rule(y, INK, 0.5);

    // ---------- headline figures
    const found = data.search?.yourPosition;
    const figures = [
      { label: 'Your rank', value: rankLabel(me), unit: `of ${c.siteCount}`, color: INK },
      { label: 'Your score', value: String(Math.round(me.score)), unit: '/ 100', color: colorFor(me.score) },
      data.search
        ? { label: 'Your place on Google today', value: found ? `#${found}` : 'None', unit: found ? '' : `in top ${data.search.resultsChecked}`, color: found ? INK : BAD }
        : { label: 'Websites compared', value: String(c.siteCount), unit: '', color: INK },
      { label: 'Things to fix', value: String(c.fixes.length), unit: '', color: c.fixes.length ? MID : GOOD },
    ];
    const fw = CW / figures.length;
    figures.forEach((f, i) => {
      const x = M + i * fw + (i ? 4 : 0);
      font(8, 'normal', MUTED); text(f.label, x, y + 6);
      font(20, 'bold', f.color); text(f.value, x, y + 16);
      const width = doc.getTextWidth(clean(f.value));
      if (f.unit) { font(8.5, 'normal', MUTED); text(f.unit, x + width + 1.5, y + 16); }
      if (i) { doc.setDrawColor(...RULE); doc.setLineWidth(0.2); doc.line(M + i * fw, y + 2, M + i * fw, y + 19); }
    });
    y += 21;
    rule(y);

    // ---------- ranking
    heading('Ranking');
    c.ranking.forEach((s) => {
      need(10);
      const mine = s.index === 0;
      if (mine) { fill(M, y - 1.5, CW, 9.5, ACCENT_BG); fill(M, y - 1.5, 1, 9.5, ACCENT); }
      font(10, 'bold'); text(rankLabel(s), M + 3, y + 4.5);
      font(10, mine ? 'bold' : 'normal'); doc.text(fit(mine ? `${s.name} (you)` : s.name, 58), M + 18, y + 4.5);
      fill(M + 80, y + 2.2, 82, 2, RULE);
      fill(M + 80, y + 2.2, Math.max(2, 0.82 * s.score), 2, mine ? ACCENT : INK);
      font(11, 'bold'); text(String(Math.round(s.score)), W - M - 2, y + 4.5, { align: 'right' });
      y += 9.5;
      rule(y - 1.5);
    });

    // ---------- what each website has
    const colW = Math.min(24, 112 / order.length);
    const labelW = CW - colW * order.length;
    const tableHead = () => {
      order.forEach((i, k) => {
        font(7.5, 'bold', i === 0 ? ACCENT : MUTED);
        doc.text(fit(i === 0 ? 'You' : c.sites[i].name, colW - 1.5), M + labelW + colW * k + colW / 2, y + 2, { align: 'center' });
      });
      y += 5;
      rule(y, INK, 0.3);
    };
    const mineColumn = (h) => fill(M + labelW + colW * order.indexOf(0), y, colW, h, ACCENT_BG);
    heading('What each website has', 40);
    tableHead();
    c.features.forEach((f) => {
      if (y + 8 > H - 18) { newPage(); tableHead(); }
      mineColumn(7.4);
      font(9, 'normal'); doc.text(fit(f.label, labelW - 3), M, y + 5);
      order.forEach((i, k) => tick(M + labelW + colW * k + colW / 2, y + 3.7, f.values[i]));
      y += 7.4;
      rule(y);
    });

    // ---------- the two lists
    const list = (title, items, color, empty) => {
      heading(title, 24);
      if (!items.length) { font(9, 'normal', MUTED); text(empty, M, y + 2); y += 8; return; }
      items.forEach((it) => {
        font(9, 'normal');
        const lines = doc.splitTextToSize(clean(it), CW - 6);
        need(lines.length * 4.4 + 4);
        fill(M, y + 0.6, 2, 2, color);
        font(9, 'normal'); doc.text(lines, M + 5, y + 2.8);
        y += lines.length * 4.4 + 2.6;
        rule(y - 1);
      });
    };
    list('They have it, you don’t', c.theyHave.map((i) => `${i.label}  (on ${i.names.join(', ')})`), BAD, 'Nothing found that competitors have and you don’t.');
    list('You have it, they don’t', c.youHave.map((i) => `${i.label}  (missing on ${i.names.join(', ')})`), GOOD, 'Nothing found that only you have.');

    // ---------- fix list
    heading('Fix list, most useful first', 36);
    if (!c.fixes.length) { font(9, 'normal', MUTED); text('Nothing left to fix on the checks we compared.', M, y + 2); y += 8; }
    c.fixes.forEach((f, n) => {
      font(8.5, 'normal');
      const lines = doc.splitTextToSize(clean(f.fix), CW - 14).slice(0, 3);
      const h = 8 + lines.length * 4;
      need(h + 3);
      font(12, 'bold', ACCENT); text(String(n + 1).padStart(2, '0'), M, y + 4);
      font(10, 'bold'); doc.text(fit(f.title, CW - 58), M + 12, y + 4);
      font(8, 'normal', MUTED); text(`+${pts(f.gain)} points  |  about ${mins(f.minutes)}`, W - M, y + 4, { align: 'right' });
      font(8.5, 'normal', MUTED); doc.text(lines, M + 12, y + 9);
      y += h + 2;
      rule(y - 1);
      y += 1;
    });

    // ---------- working / not working
    list('Working well on your site', c.working, GOOD, 'Nothing passed yet.');
    list('Not working yet', c.broken, BAD, 'No problems found.');

    // ---------- area scores
    const cats = c.categories.filter((k) => k.checks > 0);
    heading('Score by area', 16 + cats.length * 9);
    tableHead();
    cats.forEach((k) => {
      need(9);
      mineColumn(8);
      font(9, 'normal'); doc.text(fit(k.title, labelW - 3), M, y + 5.3);
      order.forEach((i, col) => { font(9.5, 'bold', colorFor(k.scores[i])); text(String(Math.round(k.scores[i])), M + labelW + colW * col + colW / 2, y + 5.3, { align: 'center' }); });
      y += 8;
      rule(y);
    });

    // ---------- method
    need(26); y += 8;
    font(8, 'normal', MUTED);
    const note = `How we checked: the public homepage, contact page and a sample of links of each website. The score uses only the ${c.method.basisChecks} checks we could measure on every site. No visitor numbers or sales figures are guessed. "?" means we could not check it.`
      + (data.failed.length ? ` Not included: ${data.failed.map((f) => f.input).join(', ')}.` : '');
    doc.text(doc.splitTextToSize(clean(note), CW), M, y);

    const pages = doc.getNumberOfPages();
    for (let p = 1; p <= pages; p++) {
      doc.setPage(p);
      rule(H - 13);
      font(8, 'normal', MUTED);
      text('LeadLeak  |  getleadleak.vercel.app', M, H - 8);
      text(`${p} / ${pages}`, W - M, H - 8, { align: 'right' });
    }
    return doc;
  };
})();
