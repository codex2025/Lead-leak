// Publishes the paste-in fixes into the owner's GitHub repository, for websites whose host deploys
// from GitHub (Vercel, Netlify, Hostinger Git deploy, GitHub Pages, a GitHub Action).
// The owner gives a token limited to the one repository. It is used for the one request and never
// stored or logged. Our code sits between two marker comments, so publishing again replaces it and
// undo restores the file as it was before our commit.
import { ScanError } from './safeFetch.js';

const API = 'https://api.github.com';
const START = '<!-- LeadLeak start -->';
const END = '<!-- LeadLeak end -->';
const OURS = /\s*<!-- LeadLeak start -->[\s\S]*?<!-- LeadLeak end -->\n?/g;

export function cleanRepo(value) {
  const m = /^(?:https?:\/\/github\.com\/)?([A-Za-z0-9_.-]{1,100})\/([A-Za-z0-9_.-]{1,100}?)(?:\.git)?\/?$/.exec(String(value || '').trim());
  if (!m || m[1].startsWith('.') || m[2].startsWith('.')) throw new ScanError('bad_url', 'Enter the repository as owner/name, for example acme/website.');
  return `${m[1]}/${m[2]}`;
}

export function cleanToken(value) {
  const t = String(value || '').trim();
  if (!/^(gh[pousr]_[A-Za-z0-9]{20,255}|github_pat_[A-Za-z0-9_]{20,255})$/.test(t)) {
    throw new ScanError('bad_url', 'Paste a GitHub token. It starts with github_pat_ or ghp_.');
  }
  return t;
}

export function cleanPath(value) {
  const p = String(value || 'index.html').trim().replace(/^\/+/, '');
  if (!/^[A-Za-z0-9_.\/-]{1,200}$/.test(p) || p.split('/').some((x) => x === '' || x === '.' || x === '..') || !/\.html?$/i.test(p)) {
    throw new ScanError('bad_url', 'Enter the page file in the repository, for example index.html or public/index.html.');
  }
  return p;
}

export const cleanCommit = (value) => {
  const c = String(value || '').trim();
  if (!/^[0-9a-f]{40}$/.test(c)) throw new ScanError('bad_url', 'That commit is not known.');
  return c;
};

const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The page with our blocks in place. Earlier LeadLeak blocks are replaced, never stacked. */
export function applyToHtml(html, blocks) {
  let out = String(html || '').replace(OURS, '');
  if (blocks.title && /<title[^>]*>[\s\S]*?<\/title>/i.test(out)) {
    out = out.replace(/<title[^>]*>[\s\S]*?<\/title>/i, () => `<title>${escText(blocks.title)}</title>`);
  }
  const head = [];
  if (blocks.description) {
    out = out.replace(/\s*<meta\b[^>]*name\s*=\s*["']description["'][^>]*>/gi, '');
    head.push(`<meta name="description" content="${escAttr(blocks.description)}">`);
  }
  if (blocks.head) head.push(blocks.head);
  if (head.length) {
    const add = `\n${START}\n${head.join('\n')}\n${END}\n`;
    const at = out.search(/<\/head>/i);
    out = at < 0 ? add + out : out.slice(0, at) + add + out.slice(at);
  }
  if (blocks.body) {
    const add = `\n${START}\n${blocks.body}\n${END}\n`;
    const at = out.toLowerCase().lastIndexOf('</body>');
    out = at < 0 ? out + add : out.slice(0, at) + add + out.slice(at);
  }
  return out;
}

function explain(status, what) {
  if (status === 401) return 'GitHub did not accept the token. Create a new one and paste it again.';
  if (status === 403) return `The token is not allowed to ${what}. Give it Contents: read and write on this repository.`;
  if (status === 404) return 'GitHub could not find that repository or file, or the token cannot see it.';
  if (status === 409 || status === 422) return 'The file changed on GitHub while we were working. Try again.';
  return `GitHub answered with an error (${status}).`;
}

/** One GitHub API call. */
export async function gh(token, method, path, body, { fetchImpl = fetch, what = 'read this repository' } = {}) {
  let res;
  try {
    res = await fetchImpl(API + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'LeadLeak',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ScanError('fetch_failed', 'GitHub could not be reached. Try again in a moment.');
  }
  if (!res.ok) throw new ScanError('github', explain(res.status, what), res.status);
  return res.json();
}

const contentsPath = (repo, path) => `/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`;
const decode = (b64) => Buffer.from(String(b64 || ''), 'base64').toString('utf8');
const encode = (text) => Buffer.from(text, 'utf8').toString('base64');

export async function ghConnect({ repo, token, path }, opts = {}) {
  const r = await gh(token, 'GET', `/repos/${repo}`, null, opts);
  const branch = r.default_branch || 'main';
  const file = await gh(token, 'GET', `${contentsPath(repo, path)}?ref=${encodeURIComponent(branch)}`, null, opts);
  if (Array.isArray(file) || file.type !== 'file') throw new ScanError('github', `${path} is not a file in ${repo}.`);
  return { repo: r.full_name || repo, branch, path, canPush: r.permissions ? Boolean(r.permissions.push) : null, url: r.html_url || `https://github.com/${repo}` };
}

/** Commits the page with our blocks straight to the default branch, as the owner chose. */
export async function ghPublish({ repo, token, path }, blocks, opts = {}) {
  const r = await gh(token, 'GET', `/repos/${repo}`, null, opts);
  const branch = r.default_branch || 'main';
  const file = await gh(token, 'GET', `${contentsPath(repo, path)}?ref=${encodeURIComponent(branch)}`, null, opts);
  const before = decode(file.content);
  const after = applyToHtml(before, blocks);
  if (after === before) return { unchanged: true, branch, path };
  const put = await gh(token, 'PUT', contentsPath(repo, path), {
    message: 'LeadLeak: add contact buttons and search details',
    content: encode(after),
    sha: file.sha,
    branch,
  }, { ...opts, what: 'change files in this repository' });
  return { branch, path, commit: put.commit?.sha, commitUrl: put.commit?.html_url };
}

/** Puts the file back as it was before our commit, with a new commit on the same branch. */
export async function ghUndo({ repo, token, path }, commit, opts = {}) {
  const c = await gh(token, 'GET', `/repos/${repo}/commits/${commit}`, null, opts);
  const parent = c.parents?.[0]?.sha;
  if (!parent) throw new ScanError('github', 'That commit has no earlier version to go back to.');
  const r = await gh(token, 'GET', `/repos/${repo}`, null, opts);
  const branch = r.default_branch || 'main';
  const old = await gh(token, 'GET', `${contentsPath(repo, path)}?ref=${parent}`, null, opts);
  const now = await gh(token, 'GET', `${contentsPath(repo, path)}?ref=${encodeURIComponent(branch)}`, null, opts);
  const put = await gh(token, 'PUT', contentsPath(repo, path), {
    message: 'LeadLeak: undo',
    content: old.content.replace(/\n/g, ''),
    sha: now.sha,
    branch,
  }, { ...opts, what: 'change files in this repository' });
  return { branch, path, commit: put.commit?.sha, commitUrl: put.commit?.html_url };
}
