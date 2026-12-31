import { homedir } from 'node:os';
import { join } from 'node:path';

export const GEMINI_FOLDER = join(homedir(), '.gemini');
