import { ipcMain } from 'electron';

import type { createAnswer } from './createAnswer';

import { type RequestName, requestSchemas } from '~shared/contract';

type Props = {
  answer: ReturnType<typeof createAnswer>;
  isOwnPage: (url: string) => boolean;
};

export const handleRequests = ({ answer, isOwnPage }: Props) => {
  ipcMain.handle('request', (event, name: unknown, payload: unknown) => {
    const known =
      typeof name === 'string' && Object.hasOwn(requestSchemas, name);
    if (!known || !isOwnPage(event.senderFrame?.url ?? '')) {
      return { error: { message: 'That request is not allowed.' } };
    }
    return answer(name as RequestName, payload);
  });
};
