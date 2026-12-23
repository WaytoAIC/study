import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
test('试红: 印三种绝对路径', () => assert.fail([process.cwd(), mkdtempSync(tmpdir() + '/x-'), process.execPath].join(' ')));
