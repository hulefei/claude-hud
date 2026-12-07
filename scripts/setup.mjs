// One-step install and setup of this fork on a new machine:
//   node setup.mjs [--replace]
// --replace overwrites a status line that belongs to another tool.
import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO = 'hulefei/claude-hud';
const NAME = 'claude-hud';
const ID = `${NAME}@${NAME}`;
const SETTINGS = [
  'display.timeFormat=elapsed',
  'display.usagePace=true',
  'display.sevenDayThreshold=0',
  'display.hourCycle=h23',
  'display.showDailyCost=true',
];

const fail = (message) => {
  console.error(`\n安装失败：${message}`);
  process.exit(1);
};
const step = (message) => console.log(`\n==> ${message}`);

// A command string, because on Windows `claude` can be a .cmd file. Every part is a constant above.
const claude = (args, capture = false) =>
  execSync(`claude ${args}`, { encoding: 'utf8', stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit' });
const claudeJson = (args) => JSON.parse(claude(`${args} --json`, true));

// Claude Code runs the status line through Git Bash when it is installed, even if this script was
// started from PowerShell, so `hud install` has to be told.
function hasGitBash() {
  if (process.env.CLAUDE_CODE_GIT_BASH_PATH) return true;
  try {
    const git = execSync('where git', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split(/\r?\n/)[0];
    return fs.existsSync(path.join(path.dirname(git), '..', 'bin', 'bash.exe'));
  } catch {
    return false;
  }
}

const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 18)) fail(`需要 Node 22.18 以上，当前是 ${process.versions.node}`);
for (const tool of ['claude', 'git']) {
  try {
    execSync(`${tool} --version`, { stdio: 'ignore' });
  } catch {
    fail(`找不到 ${tool}，请先安装并加入 PATH`);
  }
}

try {
  const marketplace = claudeJson('plugin marketplace list').find((m) => m.name === NAME);
  const installed = () => claudeJson('plugin list').find((p) => p.id === ID);
  const switching = marketplace !== undefined && marketplace.repo !== REPO;

  if (switching) {
    step('移除原有的 claude-hud');
    if (installed()) claude(`plugin uninstall ${ID}`);
    claude(`plugin marketplace remove ${NAME}`);
  }

  if (marketplace && !switching) {
    step(`更新 ${REPO}`);
    claude(`plugin marketplace update ${NAME}`);
  } else {
    step(`添加 marketplace ${REPO}`);
    claude(`plugin marketplace add ${REPO}`);
  }

  step('安装插件');
  claude(installed() ? `plugin update ${ID}` : `plugin install ${ID}`);
  const plugin = installed();
  if (!plugin?.installPath) fail('claude plugin list 里没有找到安装结果');

  // The status line runs the highest version left in the cache, so a newer upstream copy would win.
  if (switching) {
    const versions = path.dirname(plugin.installPath);
    for (const name of fs.readdirSync(versions)) {
      if (name !== path.basename(plugin.installPath)) {
        fs.rmSync(path.join(versions, name), { recursive: true, force: true });
      }
    }
  }

  const hud = (...args) =>
    execFileSync(process.execPath, [path.join(plugin.installPath, 'hud.mjs'), ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });

  step('设置状态栏');
  const installArgs = process.argv.includes('--replace') ? ['--replace'] : [];
  if (process.platform === 'win32' && hasGitBash()) installArgs.push('--shell', 'gitbash');
  console.log(hud('install', ...installArgs).trim());

  step('写入显示配置');
  console.log(hud('set', ...SETTINGS).trim());

  const configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  console.log(`\n完成：claude-hud ${plugin.version} 已安装（${configDir}）。重启 Claude Code 后生效。`);
} catch (error) {
  fail(error.message);
}
