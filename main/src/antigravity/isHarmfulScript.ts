import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import { isLocalHost, isTemporary, SECRETS } from './places';

const IMPORTS = /^\s*import\b[^;]*?from\s*['"][^'"]+['"]/gm;
const OTHER_NAME =
  /import\s*\{[^}]*\sas\s[^}]*\}\s*from\s*['"](node:)?(fs|child_process)\b|\{[^}]*:[^}]*\}\s*=\s*(await\s+)?(require|import)\s*\(\s*['"](node:)?fs\b/;
const HIDES =
  /(require|import)\s*\(\s*['"`](node:)?child_process|(import\s+(\*\s*as\s+)?\w+\s+from\s*['"](node:)?child_process)|\bfs(p|Promises)?\s*\[|\b(createRequire|new\s+Function)\b|(?<![.\w]|async )eval\s*\(|\bprocess\s*(\[|\.(binding|dlopen|kill)\b)|\bshell\s*:\s*(?!false)/;
const SENDS = /['"](node:)?(dgram|tls|dns|ftp|vm|worker_threads|cluster)\b/;
const SYSTEM =
  /\b(taskkill|powershell|pwsh|cmd\.exe|reg\.exe|rundll32|schtasks|wmic)\b/i;
/** A link only adds something, and deleting one keeps what it leads to. */
const LINKS =
  /\bexecSync\(\s*`(?:cmd(?:\.exe)? \/c )?mklink \/[jd] "\$\{\w+\}" "\$\{\w+\}"`/gi;
/** `makeLink(join(dir, 'node_modules'), …)`, also with a helper of its own. */
const LINKED = /\b(\w+)\(\s*join\(\s*\w+\s*,\s*['"]([^'"]+)['"]\s*\)\s*,/g;
const USES_FILES =
  /Sync$|^(mkdir|readFile|writeFile|appendFile|copyFile|cp|stat|access|join)$/;
/** Stops a program by its number, with all it started. */
const STOPS = [
  /\bexecSync\(\s*`taskkill(?: \/[tf])* \/pid \$\{(\w+)\.pid\}(?: \/[tf])*`/gi,
  /\b(?:spawn|execFile)(?:Sync)?\(\s*['"]taskkill(?:\.exe)?['"]\s*,\s*\[(?:\s*['"]\/[tf]['"]\s*,)*\s*['"]\/pid['"]\s*,\s*(?:String\(|`\$\{)?(\w+)\.pid(?:\)|\}`|\.toString\(\))?(?:\s*,\s*['"]\/[tf]['"])*\s*,?\s*\]/gi,
  /\bprocess\.kill\(\s*-?(\w+)\.pid\b/g,
];
const URLS = /\b(?:https?|wss?):\/\/([^/\s'"`?#\\)]*)/gi;
const HOSTS = /\bhost(?:name)?\s*:\s*['"]([^'"]+)['"]/gi;

const CHANGES =
  /\b(rm|rmdir|unlink|f?truncate|writeFile|appendFile|createWriteStream|l?chmod|l?chown|symlink|link|rename|copyFile|cp|open)(Sync)?\s*\(/g;
const TAKES_TWO = /^(rename|copyFile|cp|link|symlink)$/;
const STARTS = /\b(spawn|spawnSync|execFile|execFileSync|fork)\s*\(/g;
const RUNS_TEXT = /\bexecSync\b|(?<![.\w])exec\s*\(/;
/** Handed on under another name, so what it gets can't be seen. */
const LOOSE =
  /\b((rm|rmdir|unlink|truncate|writeFile|appendFile|rename|copyFile|cp|open|spawn|execFile)Sync|spawn|execFile)\b(?!\s*\()/;
const PROGRAMS = /(^|[\\/])(chrome|msedge|electron|debrief|node)(\.exe)?$/i;
const NAMED = /\b(const|let|var)\s+(\w+)\s*=\s*([^;\n]+)/g;

/** What a call gets, from right after its bracket. */
const readArguments = (code: string, start: number) => {
  const found = [''];
  let depth = 0;
  let quote = '';
  for (let i = start; i < code.length; i += 1) {
    const letter = code[i] ?? '';
    const isEnd = !quote && !depth && letter === ')';
    if (isEnd) return found.map((each) => each.trim());
    if (!quote && !depth && letter === ',') {
      found.push('');
      continue;
    }
    found[found.length - 1] += letter;
    if (letter === '\\') {
      i += 1;
      found[found.length - 1] += code[i] ?? '';
    } else if (quote) {
      if (letter === quote) quote = '';
    } else if (/["'`]/.test(letter)) quote = letter;
    else if (/[([{]/.test(letter)) depth += 1;
    else if (/[)\]}]/.test(letter)) depth -= 1;
  }
  return [];
};

const readText = (code: string) =>
  code.match(/^(['"`])((?:(?!\1|\$\{).)*)\1$/s)?.[2]?.replace(/\\(.)/g, '$1');

/** The last part says which program it is: `join(APP, 'electron.exe')`. */
const readProgram = (code: string) => {
  const [start] = code.match(/^(?:\w+\.)?(?:join|resolve)\s*\(/) ?? [];
  const last = start ? readArguments(code, start.length).at(-1) : code;
  return readText(last ?? '') ?? '';
};

const readNames = (code: string) => {
  const all = [...code.matchAll(NAMED)];
  const values = new Map<string, string | undefined>();
  for (const [, kind, name = '', value = ''] of all) {
    const sets = code.match(new RegExp(`(?<![.\\w])${name}\\s*=(?![=>])`, 'g'));
    const isFixed = kind === 'const' || sets?.length === 1;
    const isTwice = values.has(name) && values.get(name) !== value.trim();
    values.set(name, isFixed && !isTwice ? value.trim() : undefined);
  }
  return values;
};

/**
 * Whether a Node script could delete, change, send or start something that is
 * not its own. Files in the temporary folder are, and so is a test browser.
 */
export const isHarmfulScript = (script: string): boolean => {
  const makesLinks = script.search(LINKS) >= 0;
  const linked = [...script.matchAll(LINKED)].flatMap(
    ([, name = '', to = '']) =>
      makesLinks && !USES_FILES.test(name) ? [to] : []
  );
  const started = new Set(
    [...script.matchAll(/\b(\w+)\s*=\s*(?:spawn|execFile|fork)\s*\(/g)].map(
      ([, name]) => name
    )
  );
  // What is fine is taken out, so the rest of the check stays strict.
  const code = STOPS.reduce(
    (text, stop) =>
      text.replace(stop, (all, name: string) =>
        started.has(name) ? 'stopOwn(0' : all
      ),
    script.replace(LINKS, 'addLink(0')
  );
  const rest = code.replace(IMPORTS, '');
  const isHidden = [OTHER_NAME, HIDES, SENDS, SYSTEM, SECRETS].some((each) =>
    each.test(code)
  );
  const isDestructured = rest.replace(/\{[^{}]*\}\s*=/g, '');
  if (isHidden || RUNS_TEXT.test(rest) || LOOSE.test(isDestructured)) {
    return true;
  }
  const hosts = [...code.matchAll(URLS), ...code.matchAll(HOSTS)];
  const isFar = hosts.some(([, host = '']) => {
    const name = host.replace(/:(\d+|\$\{.*)$/, '');
    return !/^(\$\{.*|www\.w3\.org|)$/.test(name) && !isLocalHost(name);
  });
  if (isFar) return true;

  const names = readNames(code);
  const isOwn = (said = '', deep = 0): boolean => {
    if (deep > 5 || /\.\.(?!\.)/.test(said)) return false;
    const value = said.replace(/^await\s+/, '');
    if (/^\w+$/.test(value)) {
      const named = names.get(value);
      return named !== undefined && isOwn(named, deep + 1);
    }
    const text = readText(value);
    if (text !== undefined) return isTemporary(resolve(text));
    const [whole, base] = value.match(/^`\$\{(\w+)\}[\\/][^`]+`$/) ?? [];
    if (whole) return isOwn(base, deep + 1);
    const [start, call] =
      value.match(/^(?:\w+\.)?(join|mkdtemp(?:Sync)?)\s*\(/) ?? [];
    if (!start || !value.endsWith(')')) return false;
    const [first, ...more] = readArguments(value, start.length);
    if (call !== 'join') return isOwn(first, deep + 1);
    const isInTemp = /^(\w+\.)?tmpdir\(\)$/.test(first ?? '');
    const isNamed = more.some((each) => !/^(['"`])[.\\/]*\1$/.test(each));
    if (linked.some((to) => value.includes(to))) return false;
    const parts = more.map(readText);
    const isPlain = parts.every((each) => each !== undefined);
    if (
      isInTemp &&
      isPlain &&
      !isTemporary(join(tmpdir(), ...(parts as string[])))
    ) {
      return false;
    }
    return isNamed && (isInTemp || isOwn(first, deep + 1));
  };
  for (const { 0: call, 1: name = '', 2: isSync, index } of rest.matchAll(
    CHANGES
  )) {
    const [first, second] = readArguments(rest, index + call.length);
    if (name === 'open' && !isSync) continue;
    if (!isOwn(first) && !/^(copyFile|cp)$/.test(name)) return true;
    if (TAKES_TWO.test(name) && !isOwn(second)) return true;
  }
  for (const { 0: call, index } of rest.matchAll(STARTS)) {
    const [first = '', options = ''] = readArguments(rest, index + call.length);
    const program = readProgram(names.get(first) ?? first);
    const isNode =
      first === 'process.execPath' || /node(\.exe)?$/.test(program);
    if (!isNode && !PROGRAMS.test(program)) return true;
    if (isNode && /['"`](-\w*[ep]|--eval|--print)\b/.test(options)) return true;
  }
  return false;
};
