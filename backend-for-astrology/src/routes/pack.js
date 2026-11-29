'use strict';
const E = require('../entitlements'); const P = require('../pack');
module.exports = {
  'GET /api/pack': {
    limit: 'pack',
    query: true,
    handler: async (_in, ctx) => {
      if (!E.canGetPack(ctx.user) || !ctx.user.id) throw Object.assign(new Error('upgrade'), { code: 402, upgrade: 'pack' });
      const r = P.build(ctx.user.id, ctx.env, undefined, ctx.query && ctx.query.app);
      return { pack: r.pack, iat: r.iat, exp: r.exp, sha256: r.sha256 };
    },
  },
};
