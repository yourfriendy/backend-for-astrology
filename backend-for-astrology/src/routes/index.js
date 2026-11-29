'use strict';
const routes = {
  'GET /api/health': { auth: false, handler: async () => ({ enginesLoaded: { bc: true, sky3d: false }, version: '0.1.0' }) },
};
Object.assign(routes, require('./chart'));
Object.assign(routes, require('./pack'));
Object.assign(routes, require('./admin'));
Object.assign(routes, require('./account'));
{ const t = require('./tools'); for (const k of Object.keys(t)) if (k.startsWith('POST ')) routes[k] = t[k]; }
module.exports = routes;
