// Hash-based router. Routes are { pattern: '/path/:id', render(params) } and we match in order.

let routes = [];
let mount = null;
let activeCleanup = null;

function parseHash() {
  const hash = location.hash.replace(/^#/, '') || '/';
  return hash;
}

function matchRoute(path) {
  for (const r of routes) {
    const keys = [];
    const re = new RegExp(
      '^' +
        r.pattern
          .replace(/:[^/]+/g, (k) => {
            keys.push(k.slice(1));
            return '([^/]+)';
          })
          .replace(/\//g, '\\/') +
        '$'
    );
    const m = path.split('?')[0].match(re);
    if (m) {
      const params = {};
      keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      const query = Object.fromEntries(new URLSearchParams(path.split('?')[1] ?? ''));
      return { route: r, params, query };
    }
  }
  return null;
}

async function render() {
  if (typeof activeCleanup === 'function') {
    try { activeCleanup(); } catch (err) { console.warn('cleanup error', err); }
    activeCleanup = null;
  }
  const path = parseHash();
  const matched = matchRoute(path);
  if (!matched) {
    mount.innerHTML = '<div class="empty">Not found</div>';
    return;
  }
  const result = await matched.route.render({ params: matched.params, query: matched.query, mount });
  // Pages may return a cleanup function (camera teardown, intervals, etc.)
  if (typeof result === 'function') activeCleanup = result;
}

export function startRouter(rootEl, defs) {
  mount = rootEl;
  routes = defs;
  window.addEventListener('hashchange', render);
  render();
}
