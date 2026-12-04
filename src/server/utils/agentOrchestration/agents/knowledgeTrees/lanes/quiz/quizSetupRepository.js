import { randomUUID } from 'node:crypto';
import {
  getPersonalCacheContext, readPersonalCacheNotes, mutatePersonalCacheNotes, deletePersonalCachePath,
} from '@/server/utils/agentOrchestration/personalCacheTreeRepository';
import { assertInteractionId, interactionError } from '@/shared/interactions';

const path = (id) => ['Knowledge Trees', 'Quiz Setups', 'By Setup ID', assertInteractionId(id)];

function validate(state, id) {
  if (!state || state.schemaVersion !== 1 || state.id !== id ||
      !Number.isSafeInteger(state.version) || state.version < 0 ||
      !['tree', 'roots', 'ready', 'prepared'].includes(state.phase) ||
      !Array.isArray(state.rootIds) || !Array.isArray(state.mapping)) {
    throw interactionError('Invalid saved quiz setup.', 409);
  }
  return state;
}

export async function readQuizSetup(principal, id) {
  const { personalCacheTreeId: treeId } = await getPersonalCacheContext(principal);
  const notes = await readPersonalCacheNotes({ treeId, principal, pathSegments: path(id) });
  if (!notes) {
    throw interactionError('This quiz setup is no longer available. If it was already prepared, resume the saved quiz; otherwise start fresh source selection.', 404);
  }
  return validate(JSON.parse(notes), id);
}

export async function saveQuizSetup(principal, previous, patch) {
  const id = previous?.id ?? randomUUID();
  const { personalCacheTreeId: treeId, updatedBy } = await getPersonalCacheContext(principal);
  return mutatePersonalCacheNotes({
    treeId, principal, updatedBy, pathSegments: path(id), createIfMissing: !previous,
    mutate(notes) {
      if (previous && (!notes || validate(JSON.parse(notes), id).version !== previous.version) || !previous && notes) {
        throw interactionError('Quiz setup changed. Rediscover its current choices.', 409);
      }
      const state = {
        schemaVersion: 1, id, version: 0, phase: 'tree', treeId: null, rootIds: [],
        mapping: [], specification: null, collectionId: null, quizId: null,
        ...previous, ...patch, updatedAt: new Date().toISOString(),
      };
      state.version++;
      validate(state, id);
      return { notes: JSON.stringify(state), result: state };
    },
  });
}

export async function deleteQuizSetup(principal, setup) {
  validate(setup, setup.id);
  if (setup.phase !== 'prepared' || !setup.quizId) {
    throw interactionError('Only a completed quiz setup can be removed.', 409);
  }
  const { personalCacheTreeId: treeId } = await getPersonalCacheContext(principal);
  if (!await deletePersonalCachePath({ treeId, principal, pathSegments: path(setup.id) })) {
    throw interactionError('Could not remove the completed quiz setup. Resume the saved quiz rather than preparing another one.', 409);
  }
}

export async function findQuizSetupForCollection(principal, collection) {
  if (collection.owner?.type !== 'quiz-setup') return null;
  const setup = await readQuizSetup(principal, collection.owner.id);
  if (setup.collectionId !== collection.id) throw interactionError('This quiz selection has been superseded.', 409);
  return setup;
}
