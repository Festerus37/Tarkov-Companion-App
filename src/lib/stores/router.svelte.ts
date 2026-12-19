// Minimal hash router: #/quests/abc?x=1  ->  { parts: ['quests','abc'], query: {x:'1'} }
// Hash routing works from the bundled Tauri files without any server config.

export interface Route {
  parts: string[];
  query: Record<string, string>;
  raw: string;
}

function parse(hash: string): Route {
  const raw = hash.replace(/^#\/?/, '');
  const [path, qs = ''] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  const query = Object.fromEntries(new URLSearchParams(qs));
  return { parts, query, raw };
}

class Router {
  route = $state<Route>(parse(location.hash));
  /** The exact Raid Planner (map + every option) left by following any link out of it.
   *  The header shows a back arrow to it until you are in the planner again. */
  plannerReturn = $state<string | null>(null);

  constructor() {
    addEventListener('hashchange', () => {
      const prev = this.route;
      this.route = parse(location.hash);
      if (this.route.parts[0] === 'planner') this.plannerReturn = null;
      else if (prev.parts[0] === 'planner' && prev.parts[1]) this.plannerReturn = `#/${prev.raw}`;
    });
  }

  go(path: string) {
    location.hash = path.startsWith('#') ? path : `#/${path.replace(/^\//, '')}`;
  }

  /** Change the query string without adding a history entry. */
  setQuery(query: Record<string, string>) {
    const path = this.route.parts.map(encodeURIComponent).join('/');
    const qs = new URLSearchParams(query).toString();
    history.replaceState(null, '', `#/${path}${qs ? `?${qs}` : ''}`);
    this.route = parse(location.hash);
  }
}

export const router = new Router();

export const href = (...parts: string[]) => `#/${parts.map(encodeURIComponent).join('/')}`;
