import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { splitCommand } from '../board/splitCommand';
import { isInside } from '../isInside';

import { HARMLESS, isUnsure, WHOLE } from './judgeRules';

const LOOKS =
  /^(get-(childitem|content|item|location|filehash)|gci|ls|dir|gc|cat|type|gi|pwd|select-(string|object)|sls|select|(test|resolve|split|join)-path|(where|sort|measure|group|compare)-object|where|\?|sort|measure|group|format-(table|list)|ft|fl|out-(string|null)|write-(output|host)|echo|findstr)$/;
const GO = /^(cd|set-location|sl)$/;
const GIT_LOOKS = /^(status|diff|log|show|blame|ls-files|rev-parse)$/;
/** These write a file or start another program. */
const GIT_ACTS = /^--(ou|op|ex|textc)/;
const RG_ACTS = /^--(pre|hostname)/;
/** With more words, `foreach-object` can call any method, like `Delete`. */
const ALONE = /^(if|else|elseif|foreach-object|%|-not|!|(\.\w+)+)$/;
/** What a command goes on with after a part in brackets. */
const GOES_ON =
  /^-(path|pattern|context|recurse|include|exclude|filter|name|force|first|last|raw|simplematch|erroraction)$/;
const ITEM = /^!?\$_(\.\w+)*$/;
/** Other drives like `env:`, and other computers. */
const ELSEWHERE = /\$\w+:|::|(^|[,=])([a-z]\w+:|[\\/]{2})/i;
/** `$file.Delete()`, also in the middle of a command. */
const CALLS = /[^\s;|&({=,!]\(/;

/**
 * Whether a PowerShell command only looks, which the Read tool may do too.
 * `isAllowed` says it for a part that your own rules allow.
 */
export const onlyLooks = (
  command: string,
  folder: string,
  isAllowed: (words: string[]) => boolean = () => false
): boolean => {
  if (isUnsure(command)) return false;
  const text = command.replace(HARMLESS, '');
  if (CALLS.test(text.replace(WHOLE, 'x'))) return false;
  const parts = splitCommand(text, '`');
  let place = folder;
  return (
    parts.length > 0 &&
    parts.every(({ words, depth }, i) => {
      if (isAllowed(words)) return true;
      const [first = '', second = ''] = words;
      const name = first.toLowerCase();
      if (GO.test(name)) {
        const isPlain = words.length === 2 && !/^-|[$~*?[]/.test(second);
        if (i || depth || !isPlain) return false;
        place = resolve(folder, second);
        return isInside(place, folder);
      }
      if (words.some((word) => ELSEWHERE.test(word))) return false;
      if (name === 'git') {
        // Elsewhere, files that look like a repository could start a program.
        const isRepo = existsSync(join(place, '.git'));
        const acts = words.some((word) => GIT_ACTS.test(word));
        return isRepo && GIT_LOOKS.test(second) && !acts;
      }
      if (name === 'rg') return !words.some((word) => RG_ACTS.test(word));
      if (ALONE.test(name)) return words.length === 1;
      if (ITEM.test(first)) return !words.some((word) => word.includes('='));
      return LOOKS.test(name) || GOES_ON.test(name);
    })
  );
};
