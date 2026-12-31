const TAG = 'debrief_instructions';
const WRAPPED = new RegExp(`^<${TAG}>[\\s\\S]*?</${TAG}>\\s*`);

/** What the agent is told besides the message itself. */
export const addInstructions = (parts: string[], message: string) =>
  [parts.length && `<${TAG}>\n${parts.join('\n\n')}\n</${TAG}>`, message]
    .filter(Boolean)
    .join('\n\n');

const PICTURES = 'The user sent these pictures. Open each of them first:';

/** Has to be the last part, as all below it is counted. */
export const namePictures = (files: string[]) =>
  files.length && [PICTURES, ...files].join('\n');

export const countPictures = (text: string) => {
  const [told = ''] = text.match(WRAPPED) ?? [];
  const [, files = ''] = told.split(`${PICTURES}\n`);
  return files.split('\n').filter((line) => line && !line.startsWith('<'))
    .length;
};

export const cutInstructions = (text: string) => text.replace(WRAPPED, '');
