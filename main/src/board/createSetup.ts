import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import type { createAgents } from '../agents/createAgents';
import type { createCopies } from '../copies/createCopies';
import { createStore } from '../createStore';
import { listRuleFiles, RULES } from '../rules/listRuleFiles';
import { listSkills } from '../skills/listSkills';

import { FIRST_LIMITS, upgradeFlow, wireUp } from './upgradeFlow';

import {
  type FlowSchema,
  flowSchema,
  type RouteSchema,
  type SetupSchema,
} from '~shared/board';
import type { RequestPayload } from '~shared/contract';
import { cutCircles } from '~shared/routes/cutCircles';
import { draftRoute } from '~shared/routes/draftRoute';
import { removeBlock } from '~shared/routes/removeBlock';
import { toBlockId } from '~shared/routes/toBlockId';
import { USUAL_STEPS } from '~shared/steps';

const savedFlowSchema = z.preprocess(upgradeFlow, flowSchema);

const FIRST_FLOW: FlowSchema = {
  steps: USUAL_STEPS,
  routes: [
    {
      ...draftRoute('feature', { steps: USUAL_STEPS, routes: [] }),
      steps: USUAL_STEPS.map(({ id }) => id),
    },
  ],
  mascots: {},
  ...FIRST_LIMITS,
  atOnce: 2,
  pauseAt: 80,
  bring: [],
};
const TEXTS = ['', RULES, 'docs'];

type Props = {
  agents: ReturnType<typeof createAgents>;
  copies: ReturnType<typeof createCopies>;
  userFolder: string;
};

const listTexts = async (project: string) => {
  const lists = await Promise.all(
    TEXTS.map(async (folder) => {
      const files = await readdir(join(project, folder)).catch(() => []);
      return files
        .filter((file) => file.endsWith('.md'))
        .map((file) => (folder ? `${folder}/${file}` : file));
    })
  );
  return [...new Set([...lists.flat(), ...(await listRuleFiles(project))])];
};

export const createSetup = ({ agents, copies, userFolder }: Props) => {
  const open = (project: string) =>
    createStore(
      join(project, '.claude', 'office.json'),
      savedFlowSchema,
      FIRST_FLOW
    );

  const readFlow = async (project: string): Promise<FlowSchema> => {
    const [flow, all] = await Promise.all([
      open(project).read(),
      agents.list(project),
    ]);
    const known = new Set(all.map(({ name }) => name));
    const leave = (route: RouteSchema) =>
      route.blocks
        .filter(({ agent }) => !known.has(agent))
        .map(toBlockId)
        .reduce(removeBlock, { ...route, wires: cutCircles(route.wires) });
    return { ...flow, routes: flow.routes.map(leave) };
  };

  const saveFlow = async (project: string, flow: FlowSchema) => {
    const round = flow.routes.find(
      ({ wires }) => cutCircles(wires).length < wires.length
    );
    if (round) throw new Error(`${round.name} would go round in a circle.`);
    await open(project).change(() => flow);
  };

  const read = async (project: string): Promise<SetupSchema> => {
    const [flow, all, skills, files, ignored, canCopy] = await Promise.all([
      readFlow(project),
      agents.list(project),
      listSkills([
        join(project, '.claude', 'skills'),
        join(userFolder, 'skills'),
      ]),
      listTexts(project),
      copies.listLeftOut(project),
      copies.canCopy(project),
    ]);
    return { flow, agents: all, skills, files, ignored, copies: canCopy };
  };

  const startTeam = async (project: string) => {
    const { places, mascots } = await agents.startTeam(project);
    const flow = await readFlow(project);
    const isUsual = (id: string) => USUAL_STEPS.some((step) => step.id === id);
    const steps = [
      ...USUAL_STEPS,
      ...flow.steps.filter(({ id }) => !isUsual(id)),
    ];
    const feature = wireUp(places, steps);
    const quick = draftRoute('quick', { steps, routes: [feature] });
    const question = draftRoute('question', { steps, routes: [feature] });
    const routes = [feature, quick, question];
    await saveFlow(project, { ...flow, steps, routes, mascots });
  };

  /** The flow is from before, as `readFlow` leaves out unknown agents. */
  const renameIn = async (
    project: string,
    flow: FlowSchema,
    was: string,
    name: string
  ) => {
    const { [was]: mascot, ...mascots } = flow.mascots;
    if (mascot) mascots[name] = mascot;
    const rename = (route: RouteSchema): RouteSchema => {
      const ids = new Map<string, string>();
      const blocks = route.blocks.map((block) => {
        const next = block.agent === was ? { ...block, agent: name } : block;
        ids.set(toBlockId(block), toBlockId(next));
        return next;
      });
      const wires = route.wires.map((wire) => ({
        ...wire,
        from: ids.get(wire.from) ?? wire.from,
        to: ids.get(wire.to) ?? wire.to,
      }));
      return { ...route, blocks, wires };
    };
    const routes = flow.routes.map(rename);
    await saveFlow(project, { ...flow, routes, mascots });
  };

  const saveAgent = async (
    project: string,
    form: Parameters<typeof agents.save>[1],
    was?: string
  ) => {
    const flow = await readFlow(project);
    await agents.save(project, form, was);
    const name = form.name ?? was;
    if (!was || !name || was === name) return;
    await renameIn(project, flow, was, name);
  };

  const saveAgentFile = async (file: RequestPayload<'saveAgentFile'>) => {
    const { project, name } = file;
    const flow = await readFlow(project);
    const reply = await agents.saveFile(file);
    if (reply.saved && reply.name !== name) {
      await renameIn(project, flow, name, reply.name);
    }
    return reply;
  };

  /** Otherwise the next agent with that name would get its looks. */
  const removeAgent = async (project: string, name: string) => {
    await agents.remove(project, name);
    const flow = await readFlow(project);
    const { [name]: _, ...mascots } = flow.mascots;
    await saveFlow(project, { ...flow, mascots });
  };

  return {
    ...{ read, readFlow, saveFlow, startTeam },
    ...{ saveAgent, saveAgentFile, removeAgent },
  };
};
