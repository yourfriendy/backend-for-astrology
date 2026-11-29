'use strict';
require('http').createServer(require('./app')).listen(process.env.PORT || 3001, () => console.log('backend on http://localhost:' + (process.env.PORT || 3001)));
