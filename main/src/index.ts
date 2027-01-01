import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  net,
  powerMonitor,
  powerSaveBlocker,
  protocol,
  session,
  shell,
} from 'electron';

import { createAgents } from './agents/createAgents';
import { createArchive } from './agents/createArchive';
import { GEMINI_FOLDER } from './antigravity/geminiFolder';
import { createBoards } from './board/createBoards';
import { createSetup } from './board/createSetup';
import { createAsks } from './chats/createAsks';
import { createChats } from './chats/createChats';
import { createHistory } from './chats/createHistory';
import { CLAUDE_FOLDER } from './claude/claudeFolder';
import { createClaude } from './claude/createClaude';
import { readTrusted } from './claude/readTrusted';
import { createCopies } from './copies/createCopies';
import { createAnswer } from './createAnswer';
import { createMakers } from './createMakers';
import { createNotices } from './createNotices';
import { createProcesses } from './createProcesses';
import { createSlowLog } from './createSlowLog';
import { createTheme } from './createTheme';
import { createTray } from './createTray';
import { createUpdate } from './createUpdate';
import { handleRequests } from './handleRequests';
import { createJobs } from './jobs/createJobs';
import { createTerminals } from './jobs/createTerminals';
import { startVscode } from './jobs/startVscode';
import { createOldSetups } from './oldSetups/createOldSetups';
import { createChanges } from './projects/createChanges';
import { createProjects } from './projects/createProjects';
import { createDevices } from './remote/createDevices';
import { createPairing } from './remote/createPairing';
import { createPush } from './remote/createPush';
import { createRemote } from './remote/createRemote';
import { createTailscale } from './remote/createTailscale';
import { createRemoteAnswer } from './remote/remoteRequests';
import { createRules } from './rules/createRules';
import { createSetupRepos } from './setupRepos/createSetupRepos';
import { createAskWeb } from './skills/askWeb';
import { createGithub } from './skills/createGithub';
import { createOnline } from './skills/createOnline';
import { createRecords } from './skills/createRecords';
import { createSkills } from './skills/createSkills';
import { createSources } from './skills/createSources';
import { createTokenWorker } from './usage/createTokenWorker';
import { createUsage } from './usage/createUsage';
import startTokenWorker from './usage/tokenWorker?nodeWorker';
import { createVersions } from './versions/createVersions';
import { createTranscriber } from './voice/createTranscriber';

const PAGE = 'app://office/index.html';
// `DEV` is false in a build, so nothing outside can swap the page there.
const DEV_PAGE = import.meta.env.DEV
  ? process.env.ELECTRON_RENDERER_URL
  : undefined;
const READ_AHEAD = 5000;
const WEB = join(import.meta.dirname, '../renderer');
const PHONE = join(import.meta.dirname, '../phone');

// With the graphics card, Windows drew at most 60 frames a second.
app.disableHardwareAcceleration();

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'app',
    privileges: { standard: true, secure: true, supportFetchAPI: true },
  },
]);

const servePage = () =>
  protocol.handle('app', (request) => {
    const { pathname } = new URL(request.url);
    const file = resolve(WEB, `.${decodeURIComponent(pathname)}`);
    if (!file.startsWith(WEB + sep)) return new Response(null, { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });

const OWN = new URL(DEV_PAGE ?? PAGE);
const isOwnPage = (url: string) => {
  if (!URL.canParse(url)) return false;
  const { protocol, host } = new URL(url);
  return protocol === OWN.protocol && host === OWN.host;
};

const allowMicrophoneOnly = () => {
  session.defaultSession.setPermissionRequestHandler(
    (contents, permission, answer, details) => {
      const types = ('mediaTypes' in details && details.mediaTypes) || [];
      answer(
        permission === 'media' &&
          types.length > 0 &&
          types.every((type) => type === 'audio') &&
          isOwnPage(contents.getURL())
      );
    }
  );
  session.defaultSession.setPermissionCheckHandler(
    (_, permission, origin, { mediaType }) =>
      permission === 'media' && mediaType === 'audio' && isOwnPage(origin)
  );
};

const TRAY_TEXT = {
  asking: 'An agent needs your answer',
  working: 'An agent is working',
  background: 'Something is still running',
  quiet: 'Everything is done',
};

/** Only the zoom keys. Electron's own menu would reload the page and lose text. */
const allowZoomOnly = (window: BrowserWindow) => {
  const roles = ['resetZoom', 'zoomIn', 'zoomOut'] as const;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { label: 'Zoom', submenu: roles.map((role) => ({ role })) },
    ])
  );
  window.setMenuBarVisibility(false);
};

// Windows finds the app by this when you click a notification.
const NOTICES = '{C4195B7F-B630-434C-B5DB-9BD0CDB31C1A}';
const ICON = join(app.getAppPath(), 'resources/icon.ico');
// Programs cannot run inside the package, so they are installed beside it.
const WHISPER = app.isPackaged
  ? join(process.resourcesPath, 'whisper')
  : join(app.getAppPath(), 'resources/whisper');

const openWindow = (backgroundColor: string) => {
  const window = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 860,
    minHeight: 600,
    show: false,
    backgroundColor,
    icon: ICON,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  window.once('ready-to-show', () => window.show());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', (event) => {
    if (!isOwnPage(event.url)) event.preventDefault();
  });
  window.loadURL(DEV_PAGE ?? PAGE);
  return window;
};

const start = async () => {
  const slowLog = createSlowLog(join(app.getPath('userData'), 'slow.log'));
  slowLog.watch();
  // Or a night of sleep would count as blocked.
  powerMonitor.on('suspend', slowLog.rest);
  powerMonitor.on('resume', slowLog.watch);
  app.setAppUserModelId('office');
  // Without a fixed one, every start leaves a new entry in the registry.
  app.setToastActivatorCLSID(NOTICES);
  servePage();
  allowMicrophoneOnly();

  const findUpdate = await createUpdate({
    build: join(import.meta.dirname, '..'),
    manifest: join(app.getAppPath(), 'package.json'),
  });
  const theme = await createTheme(join(app.getPath('userData'), 'theme.json'));
  const notices = await createNotices({
    file: join(app.getPath('userData'), 'notices.json'),
    icon: ICON,
    isInFront: () => window.isDestroyed() || window.isFocused(),
    onOpen: (ticket) => {
      show();
      window.webContents.send('openTicket', ticket);
    },
  });
  const devices = await createDevices(
    join(app.getPath('userData'), 'devices.json')
  );
  const push = await createPush(join(app.getPath('userData'), 'push.json'));
  const oldSetups = createOldSetups(app.getPath('userData'));
  await oldSetups.recover();
  const window = openWindow(theme.findBackground());
  theme.follow(window);
  allowZoomOnly(window);
  const processes = createProcesses();
  const claude = await createMakers({
    claude: createClaude(processes.add),
    processes,
    file: join(app.getPath('userData'), 'antigravity.json'),
  });
  const usage = createUsage({
    readChats: createTokenWorker(() => startTokenWorker({})),
    listTalks: claude.listTalks,
    askLimits: claude.usage,
    gemini: { folder: GEMINI_FOLDER, askLimits: claude.geminiLimits },
  });
  const readAhead = () =>
    setTimeout(() => usage.readTokens().catch(() => undefined), READ_AHEAD);
  if (window.isVisible()) readAhead();
  else window.once('show', readAhead);
  const history = createHistory(claude);
  const projects = createProjects({
    file: join(app.getPath('userData'), 'projects.json'),
    listChats: history.list,
    readTrusted,
    appData: dirname(app.getPath('appData')),
  });
  const asks = createAsks();
  const versions = createVersions(app.getPath('userData'));
  const agents = createAgents(CLAUDE_FOLDER, versions);
  const copies = createCopies();
  const setup = createSetup({ agents, copies, userFolder: CLAUDE_FOLDER });
  const archive = createArchive({
    folder: app.getPath('userData'),
    agents,
    setup,
    versions,
  });
  const records = createRecords(app.getPath('userData'));
  const skills = createSkills({
    agents,
    setup,
    records,
    userFolder: CLAUDE_FOLDER,
    trash: shell.trashItem,
  });
  const rules = createRules({
    agents,
    setup,
    versions,
    userFolder: CLAUDE_FOLDER,
    trash: shell.trashItem,
  });
  const askWeb = createAskWeb(fetch);
  const github = createGithub(askWeb);
  const setupRepos = createSetupRepos({
    folder: app.getPath('userData'),
    github,
    agents,
    oldSetups,
  });
  const online = createOnline({ askWeb, github, skills, records });
  const sources = createSources({ github, online, skills, records });
  const chats = createChats({
    claude,
    history,
    asks,
    // It runs whenever a chat opens, so before it changes a file.
    checkFolder: async (path) => {
      await projects.check(path);
      await oldSetups.keepDaily(path);
    },
    findAgent: async (project, name) => {
      const agent = await agents.find(project, name);
      const written = await skills.write(project, project, agent.skills);
      return { agent, skills: written };
    },
    emit: (event, project) => {
      if (!window.isDestroyed()) window.webContents.send('event', event);
      if (project) remote.tellChat(event, project);
    },
  });
  const boards = createBoards({
    folder: join(app.getPath('userData'), 'boards'),
    claude,
    findUsual: claude.findUsual,
    asks,
    agents,
    setup,
    skills,
    copies,
    findChatEnd: history.findEnd,
    checkFolder: projects.check,
    emit: (board, now, before) => {
      if (!window.isDestroyed()) window.webContents.send('board', board);
      remote.tell(board);
      remote.tellNews(board.project, now, before);
      notices.tell(board.project, now, before);
    },
  });
  const jobs = createJobs({
    checkFolder: projects.check,
    processes,
    startVscode,
  });
  const terminals = createTerminals({ checkFolder: projects.check, processes });
  const findMood = () => {
    const all = [chats, boards, jobs, terminals];
    const moods = all.map((each) => each.findMood());
    const pressing = ['asking', 'working', 'background'] as const;
    return pressing.find((mood) => moods.includes(mood)) ?? 'quiet';
  };
  const transcribe = createTranscriber(WHISPER, processes.add);
  const remote = createRemote({
    devices,
    pairing: createPairing(),
    tailscale: createTailscale(),
    push,
    keepAwake: () => {
      // The screen may still turn off.
      const id = powerSaveBlocker.start('prevent-app-suspension');
      return () => powerSaveBlocker.stop(id);
    },
    answer: createRemoteAnswer({
      answer: (name, payload) => answer(name, payload),
      listTrusted: projects.listTrusted,
      findAsking: (askId) =>
        boards.findAsking(askId) ?? chats.findAsking(askId),
    }),
    listTrusted: projects.listTrusted,
    pages: PHONE,
  });
  const untimed = createAnswer({
    claude,
    history,
    projects,
    changes: createChanges(),
    chats,
    asks,
    agents,
    archive,
    setup,
    oldSetups,
    setupRepos,
    skills,
    rules,
    online,
    sources,
    boards,
    jobs,
    terminals,
    notices,
    findVersion: async () => ({
      version: app.getVersion(),
      next: DEV_PAGE ? null : await findUpdate(),
      mood: findMood(),
    }),
    restart: async () => {
      if (!(await findUpdate())) {
        throw new Error('The new version is still being built.');
      }
      if (['asking', 'working'].includes(findMood())) {
        throw new Error('Somebody is still working.');
      }
      app.relaunch();
      app.quit();
    },
    chooseFolder: async () => {
      const { filePaths } = await dialog.showOpenDialog(window, {
        title: 'Add a folder',
        buttonLabel: 'Add this folder',
        properties: ['openDirectory', 'createDirectory'],
      });
      return filePaths[0] ?? null;
    },
    chooseSkillFolder: async () => {
      const { filePaths } = await dialog.showOpenDialog(window, {
        title: 'Add a skill',
        buttonLabel: 'Choose this folder',
        properties: ['openDirectory'],
      });
      return filePaths[0] ?? null;
    },
    remote,
    transcribe,
    usage,
  });
  const answer = slowLog.time(untimed);
  handleRequests({ answer, isOwnPage });

  let quitting = false;
  const show = () => {
    tray.hide();
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };
  const tray = createTray({
    icon: ICON,
    describe: () => TRAY_TEXT[findMood()],
    onOpen: show,
    onQuit: app.quit,
  });

  app.on('second-instance', () => {
    // Opened again while it was still closing: come back once that is done.
    if (window.isDestroyed()) app.relaunch();
    else show();
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  window.on('close', (event) => {
    if (quitting || (findMood() === 'quiet' && !remote.read().on)) return;
    event.preventDefault();
    window.hide();
    tray.show();
  });
  app.once('will-quit', async (event) => {
    event.preventDefault();
    const saved = boards.closeAll();
    notices.closeAll();
    chats.closeAll();
    await Promise.all([
      saved,
      remote.closeAll(),
      terminals.closeAll(),
      processes.closeAll(),
    ]);
    app.exit();
  });
};

if (app.requestSingleInstanceLock()) {
  app.on('window-all-closed', () => app.quit());
  app.whenReady().then(start);
} else {
  app.quit();
}
