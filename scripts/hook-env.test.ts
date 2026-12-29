import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const HOOK_ENV = resolve('scripts/hook-env.sh');

describe.skipIf(process.platform === 'win32')('hook-env.sh', () => {
  let dir: string;
  const script = (path: string, body: string) => {
    writeFileSync(path, `#!/bin/sh\n${body}\n`);
    chmodSync(path, 0o755);
  };

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'hook-env-'));
    // What a GUI client provides: the system tools, but neither node nor pnpm.
    mkdirSync(join(dir, 'system'));
    symlinkSync('/usr/bin/tail', join(dir, 'system/tail'));
    symlinkSync('/bin/cat', join(dir, 'system/cat'));
  });
  afterEach(() => rmSync(dir, { recursive: true }));

  /** Runs the hook setup with `installed` commands that only the login shell knows about. */
  function run(installed: string[], { onPath = false } = {}) {
    const tools = join(dir, 'tools');
    mkdirSync(tools);
    for (const name of installed) script(join(tools, name), 'exit 0');
    const system = join(dir, 'system');
    const shell = join(dir, 'zsh');
    // Startup files often print something, which must not end up in PATH.
    script(
      shell,
      `echo asked > ${dir}/asked; echo Welcome; printf '\\n%s' '${system}:${tools}'`,
    );
    const { status, stderr, stdout } = spawnSync(
      '/bin/sh',
      ['-c', `. '${HOOK_ENV}'; echo "PATH=$PATH"`],
      {
        encoding: 'utf8',
        env: { SHELL: shell, PATH: onPath ? `${system}:${tools}` : system },
      },
    );
    return { status, stderr, stdout, system, tools };
  }

  it('borrows the PATH of the login shell when a GUI client provides none', () => {
    const { status, stdout, stderr, system, tools } = run(['node', 'pnpm']);
    expect(stderr).toBe('');
    expect(stdout).toBe(`PATH=${system}:${tools}\n`);
    expect(status).toBe(0);
  });

  it('leaves PATH alone when everything is there', () => {
    const { status, stdout, system, tools } = run(['node', 'pnpm'], {
      onPath: true,
    });
    expect(stdout).toBe(`PATH=${system}:${tools}\n`);
    expect(status).toBe(0);
    expect(spawnSync('/bin/cat', [join(dir, 'asked')]).status).not.toBe(0);
  });

  it('stops the commit and explains what is missing', () => {
    const { status, stdout, stderr } = run(['node']);
    expect(status).toBe(1);
    expect(stdout).toBe('');
    expect(stderr).toContain('cannot find: pnpm\n');
    expect(stderr).toContain('~/.zprofile or ~/.zshrc');
  });
});
