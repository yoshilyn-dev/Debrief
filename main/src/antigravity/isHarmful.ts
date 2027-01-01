import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

import { checkGit } from '../board/checkGit';
import { listInner } from '../board/listInner';
import { splitCommand } from '../board/splitCommand';
import { isInside } from '../isInside';

import { isHarmfulScript } from './isHarmfulScript';
import { HARMLESS, WHOLE } from './judgeRules';
import { isLink, isLocalHost, isTemporary, PROTECTED, SECRETS } from './places';

type Place = { folder: string; cwd: string | undefined };

/** Text over more lines, `@'…'@`. */
const SCRIPT = /@(['"])[ \t]*\r?\n([\s\S]*?)\r?\n\1@/g;
/** PowerShell reads these another way than `splitCommand`, which could hide a part. */
const UNREADABLE =
  /--%|<#|@["']|\r(?!\n)|[\v\f\u0085\u00a0\u2028\u2029\ufeff]|[‘’‚‛“”„]/;
/** A name that is only known when it runs. */
const HIDDEN =
  /(^|[^&])&\s*[$(]|(^|[;|{(\n])\s*\.\s+[$(]|\.\s*(["'(]|\$\w+\s*\()/;
const METHODS =
  /\bio\.\w+\]\s*::\s*(?!read|exists|get|openread|opentext)|::\s*(start|load\w*|setenvironmentvariable|kill|frombase64string|create)\b|\.(delete|kill|terminate|moveto|copyto|invoke\w*|download\w+|upload\w+)\s*\(|\[(char|scriptblock|activator|wmi\w*|adsi|reflection[\w.]*|[\w.]*webclient|[\w.]*process)\]/i;

const DELETES = /^(rm|remove-item|ri|del|erase|rd|rmdir)$/;
const WRITES =
  /^(set-content|sc|add-content|ac|out-file|tee|tee-object|new-item|ni|export-(csv|clixml))$/;
const COPIES = /^(copy|cp|copy-item|cpi)$/;
const MOVES = /^(move|mv|move-item|mi|ren|rni|rename-item)$/;
const CHANGES =
  /^(add|checkpoint|clear|compress|connect|copy|debug|disable|dismount|enable|enter|expand|export|grant|import|initialize|install|invoke|mount|move|new|publish|register|remove|rename|repair|reset|restart|restore|revoke|save|send|set|start|stop|suspend|unblock|uninstall|unregister|update)-[a-z]+$/;
const FINE =
  /^(set-(location|strictmode|variable)|new-(guid|timespan|variable|temporaryfile)|start-sleep|add-member|clear-(host|variable)|remove-variable)$/;
const DANGERS =
  /^(iex|icm|sal|kill|spps|taskkill|tskill|sp|si|rp|cli|clc|clp|reg|regedit|regsvr32|rundll32|sc|net|netsh|schtasks|at|shutdown|logoff|format|diskpart|cipher|vssadmin|bcdedit|wbadmin|icacls|takeown|attrib|setx|runas|sudo|wmic|mshta|cscript|wscript|bitsadmin|certutil|msiexec|robocopy|xcopy|tar|7z|winget|choco|scoop|pip\d?|uv|gem|cargo|docker|docker-compose|kubectl|helm|firebase|gcloud|gsutil|aws|az|vercel|netlify|supabase|wrangler|heroku|fly|flyctl|railway|eas|terraform|psql|mysql|mongosh|mongo|redis-cli|sqlite3|drizzle-kit|prisma|mikro-orm|gh|ssh|scp|sftp|ftp|rsync|nc|ncat|telnet|wsl|adb)$/;
/** What is deleted through a link is gone in the real folder. */
const LINKS = /\bmklink\b|junction|symboliclink/i;
const SHELLS = /^(powershell|pwsh|cmd|(ba|z)?sh)$/;
const LANGUAGES = /^(python[\d.]*|py|perl|ruby|php|deno)$/;
const SENDS = /^(curl|wget|iwr|irm|invoke-webrequest|invoke-restmethod)$/;
const AGENTS = /^(claude|agy|gemini|codex)$/;
const AGENT_LOOKS =
  /^(--no-server )?(auth status|login --status|models|usage|--version|-v|--help)( --json)?$/;
const MANAGERS = /^(npm|pnpm|yarn|bun)$/;
const RUNS_ONE = /^(npx|pnpx|bunx)$/;
const MANAGER_LOOKS =
  /^(t|test|ls|list|ll|outdated|view|info|show|why|explain|root|prefix|bin|help)$/;
const RISKY_SCRIPT =
  /deploy|publish|release|push|migrat|drop|reset|seed|clean|purge|version|install|docker|storage|user|(^|:)db(:|$)|fix|write/i;
const MANAGER_VALUE = /^(--prefix|-C|--dir|--cwd|-w|--workspace|--filter|-F)$/;
/** Git could lose work with these that is not saved yet, or write a file. */
const GIT_ACTS =
  /^(rm|mv|apply|restore|checkout|clone|submodule|init|update-index|archive|bundle|merge-file|notes|interpret-trailers|format-patch)$/;
const GIT_OPTIONS = /^--(ou|op|ex|textc|upload-pack)/;
const SWITCHES =
  /^-(force|recurse|r|rf|append|noclobber|nonewline|passthru|confirm|whatif|container|verbose|fo|re)(:.*)?$/i;
const TARGETS = /^-(path|literalpath|filepath|destination|name|lp|pspath)$/i;

const isNone = (words: string[]) => words.length === 0;

/** What a command gets, without its options. Undefined when that can't be told. */
const listTargets = (words: string[]) => {
  const targets: string[] = [];
  for (let i = 1; i < words.length; i += 1) {
    const word = words[i] ?? '';
    if (!/^-[a-z]/i.test(word))
      targets.push(...word.split(',').filter(Boolean));
    else if (!SWITCHES.test(word)) {
      i += 1;
      if (TARGETS.test(word)) targets.push(words[i] ?? '');
    }
  }
  return targets;
};

const withTemp = (text: string) =>
  text
    .replace(/\$env:(temp|tmp)\b/gi, () => tmpdir())
    .replace(
      /\(?\bjoin-path\s+("[^"$]+"|'[^']+'|[\w:\\/.~-]+)\s+("[^"$]+"|'[^']+'|[\w.\\/-]+)(\)|(?=\s*(;|\n|$)))/gi,
      (_, base: string, name: string) =>
        `"${join(base.replace(/["']/g, ''), name.replace(/["']/g, ''))}"`
    );

/**
 * Whether a PowerShell command could delete, overwrite, stop, install or send
 * something. It prevents accidents: nothing can see through every command, so
 * what it can't read counts as harmful.
 */
export const isHarmful = (command: string, folder: string): boolean => {
  const scripts: string[] = [];
  const said = command
    .replace(SCRIPT, (_, quote: string, text: string) => {
      scripts.push(quote === '"' && /\$\(/.test(text) ? 'eval()' : text);
      return "'script'";
    })
    .replace(HARMLESS, '');
  const text = withTemp(said);
  const isUnread =
    UNREADABLE.test(text) ||
    /`(?!\r?\n)/.test(text.replace(WHOLE, '')) ||
    HIDDEN.test(text.replace(WHOLE, 'x')) ||
    METHODS.test(text.replace(/(?<=^|[\s;|&(){}])'[^']*'/g, '')) ||
    SECRETS.test(text);
  if (isUnread || scripts.some(isHarmfulScript)) return true;

  const values = new Map<string, string>();
  const fill = (word: string) =>
    word.replace(/\$(\w+)/g, (all, name: string) => values.get(name) ?? all);

  const judge = (all: string[], place: Place): boolean => {
    const words = all.map(fill);
    const [first = '', ...rest] = words;
    const name = (first.split(/[\\/]/).at(-1) ?? '')
      .toLowerCase()
      .replace(/\.(exe|cmd|bat|ps1)$/, '');
    const { cwd } = place;
    const find = (path: string) =>
      /[$~%]/.test(path) || (!cwd && !/^[a-z]:[\\/]/i.test(path))
        ? undefined
        : resolve(cwd ?? '', path);
    const isOwn = (path: string) => {
      const found = find(path);
      return found !== undefined && isTemporary(found);
    };
    const isNew = (path: string) => {
      const found = find(path);
      if (!found || /[*?[]/.test(found) || PROTECTED.test(found)) return false;
      return isInside(found, folder) && !existsSync(found);
    };
    const mayWrite = (path: string) => isOwn(path) || isNew(path);
    const inner = (command: string) => isHarmful(command, cwd ?? folder);

    if (DELETES.test(name)) {
      const targets = listTargets(words);
      const isFine = (path: string) =>
        /^env:\w+$/i.test(path) ||
        (isOwn(path) && !LINKS.test(text) && !isLink(find(path) ?? ''));
      return isNone(targets) || !targets.every(isFine);
    }
    if (MOVES.test(name)) {
      const targets = listTargets(words);
      return targets.length < 2 || !targets.every(isOwn);
    }
    if (COPIES.test(name)) {
      const targets = listTargets(words);
      return targets.length !== 2 || !mayWrite(targets[1] ?? '');
    }
    if (WRITES.test(name)) {
      const isFolder = rest.some((word) => /^(directory|dir)$/i.test(word));
      if (/^(new-item|ni)$/.test(name) && isFolder) return false;
      const [target] = listTargets(words);
      return !target || !mayWrite(target);
    }
    if (SENDS.test(name)) {
      const sites = rest.filter((word) =>
        /^\w+:\/\/|^[\w.-]+(:\d+|\/)/.test(word)
      );
      const isNear = (site: string) => {
        const url = /^\w+:\/\//.test(site) ? site : `http://${site}`;
        return URL.canParse(url) && isLocalHost(new URL(url).hostname);
      };
      const saves = rest.some((word) =>
        /^(-o\w*|--(output|remote).*|-outf\w*)$/i.test(word)
      );
      return saves || isNone(sites) || !sites.every(isNear);
    }
    if (/^(%|foreach-object)$/.test(name)) {
      return rest.some((word) => !/^-(begin|process|end)$/i.test(word));
    }
    if (/^(start|saps|start-process)$/.test(name)) return true;
    if (/^(new-object)$/.test(name)) {
      return !/^(-typename )?(ps(custom)?object|(system\.)?collections\.)/i.test(
        rest.join(' ')
      );
    }
    if (name === 'mklink') {
      const [kind = '', link = ''] = rest;
      return !/^\/[jd]$/i.test(kind) || !mayWrite(link);
    }
    if (DANGERS.test(name)) return true;
    if (CHANGES.test(name) && !FINE.test(name)) return true;
    if (SHELLS.test(name)) {
      const isCoded = rest.some((word) => /^-(e|en|enc\w*|ec)$/i.test(word));
      const inside = listInner(name, words);
      const isEmpty = !inside.join('').trim();
      return isCoded || isEmpty || inside.some(inner);
    }
    if (name === 'find')
      return rest.some((word) => /^-(delete|exec|ok)/.test(word));
    if (AGENTS.test(name)) return !AGENT_LOOKS.test(rest.join(' '));
    if (LANGUAGES.test(name)) {
      const isInline = rest.some((word) => /^-(\w*[ce])?$/.test(word));
      const isFile = rest.some(
        (word) => !word.startsWith('-') && isInside(find(word) ?? '/', folder)
      );
      return isInline || (!isFile && !/^-+v/i.test(rest[0] ?? ''));
    }
    if (name === 'git') {
      const at = rest[0] === '-C' ? 2 : 0;
      const base = at ? find(rest[1] ?? '') : cwd;
      if (!base || !isInside(base, folder)) return true;
      const own = ['git', ...rest.slice(at)];
      const action = own.slice(1).find((word) => !word.startsWith('-')) ?? '';
      const isRefused =
        checkGit(own, { cwd: base, root: folder }) !== undefined;
      return (
        isRefused ||
        GIT_ACTS.test(action) ||
        own.some((w) => GIT_OPTIONS.test(w))
      );
    }
    if (MANAGERS.test(name)) {
      const actions = rest.filter(
        (word, i) => !/^-/.test(word) && !MANAGER_VALUE.test(rest[i - 1] ?? '')
      );
      const [action = '', script = ''] = actions;
      if (!action)
        return !rest.some((word) => /^(-v|--version|--help)$/.test(word));
      if (/^run(-script)?$/.test(action)) return RISKY_SCRIPT.test(script);
      if (action === 'audit') return script === 'fix' || rest.includes('--fix');
      if (MANAGER_LOOKS.test(action)) return false;
      const scripts = name === 'npm' ? {} : readScripts(cwd);
      return !(action in scripts) || RISKY_SCRIPT.test(action);
    }
    if (RUNS_ONE.test(name)) {
      const [program = ''] = rest;
      const isThere = /^[\w.-]+$/.test(program) && hasProgram(program, cwd);
      return !isThere || judge(rest, place);
    }
    if (name === 'node') {
      const code = rest.findIndex((word) =>
        /^(-\w*[ep]|--eval|--print)$/.test(word)
      );
      if (code >= 0) return isHarmfulScript(rest[code + 1] ?? 'eval()');
      if (rest.some((word) => /^--(eval|print)=/.test(word))) return true;
      if (/^(-v|--version|--help)$/.test(rest[0] ?? '')) return false;
      const file = rest.find((word) => !word.startsWith('-'));
      if (!file) return isNone(scripts);
      const found = find(file);
      if (!found || !existsSync(found)) return true;
      if (isTemporary(found))
        return isHarmfulScript(readFileSync(found, 'utf8'));
      return !isInside(found, folder);
    }
    return false;
  };

  const folders: (string | undefined)[] = [folder];
  return splitCommand(text, '`').some(({ words: all, writes, depth }) => {
    while (folders.length <= depth) folders.push(folders.at(-1));
    folders.length = depth + 1;
    const cwd = folders[depth];
    const [, named = '', value = ''] =
      all.join(' ').match(/^\$((?:\w+:)?\w+)\s*[+-]?=\s*(.*)$/s) ?? [];
    let words = all;
    if (named) {
      if (/^env:(path|pathext|git_\w*|node_options|temp|tmp)$/i.test(named))
        return true;
      const isPath = /^[a-z]:\\[^$*?]*$/i.test(value);
      if (isPath && !depth) values.set(named, value);
      else values.delete(named);
      const start = all.findIndex((word) => word.includes('='));
      const joined = (all[start] ?? '').replace(/^[^=]*=/, '');
      words = [...(joined ? [joined] : []), ...all.slice(start + 1)];
    }
    if (/^\$\w+$/.test(words[0] ?? '') && words[1] === 'in')
      words = words.slice(2);
    while (/^(return|throw|!|-not|do|try|else|\.)$/i.test(words[0] ?? '')) {
      words = words.slice(1);
    }
    // `$file.IsReadOnly = $true`
    if (/^(\$[\w:]+)?\.[\w.]+\s*[+-]?=/.test(words.join(' '))) return true;
    if (/^(function|filter|class|workflow|trap)$/i.test(words[0] ?? ''))
      return true;

    if (
      /^(cd|set-location|sl|pushd|push-location|chdir)$/i.test(words[0] ?? '')
    ) {
      const goal = fill(
        words.filter((w, i) => i && !w.startsWith('-')).at(-1) ?? ''
      );
      const isKnown =
        goal && !/[$~%*?]/.test(goal) && (cwd || /^[a-z]:/i.test(goal));
      folders[depth] = isKnown ? resolve(cwd ?? '', goal) : undefined;
      return false;
    }
    const writesOver = writes.map(fill).some((path) => {
      const target = ['set-content', path];
      return judge(target, { folder, cwd });
    });
    return writesOver || (!isNone(words) && judge(words, { folder, cwd }));
  });
};

const readScripts = (cwd?: string): Record<string, unknown> => {
  try {
    const text = readFileSync(join(cwd ?? '', 'package.json'), 'utf8');
    return JSON.parse(text).scripts ?? {};
  } catch {
    return {};
  }
};

/** Anything else would be downloaded first. */
const hasProgram = (name: string, cwd?: string) => {
  for (let at = cwd; at; at = dirname(at) === at ? undefined : dirname(at)) {
    if (existsSync(join(at, 'node_modules', '.bin', name))) return true;
  }
  return false;
};
