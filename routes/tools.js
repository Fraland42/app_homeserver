// /tools/* routes. Each installed tool lives at public/tools/<name>/ and is
// served at /tools/<name>. Adding a new tool means dropping a directory under
// public/tools/ — no server changes required.

import { Router } from 'express';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOOLS_DIR = path.resolve(__dirname, '..', 'public', 'tools');

export function registerToolRoutes(app) {
  const tools = Router();

  tools.use('/:tool', express.static(TOOLS_DIR, {
    fallthrough: true,
    index: 'index.html',
    extensions: ['html'],
  }));

  app.use('/tools', tools);
}