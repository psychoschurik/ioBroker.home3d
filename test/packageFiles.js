'use strict';
const path = require('node:path');
const { tests } = require('@iobroker/testing');

// Only the package files; the process is started in integration.js.
tests.packageFiles(path.join(__dirname, '..'));
