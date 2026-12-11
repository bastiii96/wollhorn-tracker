// Serves the tracker from disk under http://local/: index.html for the page, other paths (js/*.js, version.txt) next to it.
const fs = require('fs');
const path = require('path');
module.exports = function serveLocal(route, file) {
  const u = new URL(route.request().url());
  const rel = decodeURIComponent(u.pathname).replace(/^\/+/, '');
  if (!rel || rel === 'index.html') return route.fulfill({body: fs.readFileSync(file), contentType: 'text/html'});
  const p = path.join(path.dirname(file), rel);
  if (!p.startsWith(path.dirname(file)) || !fs.existsSync(p)) return route.fulfill({status: 404, body: ''});
  return route.fulfill({body: fs.readFileSync(p), contentType: /\.js$/.test(p) ? 'text/javascript' : 'text/plain'});
};
