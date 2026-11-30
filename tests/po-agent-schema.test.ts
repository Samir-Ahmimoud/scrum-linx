import { describe, expect, it } from 'vitest';
import {
  BacklogDraftSchema,
  BacklogDraftStorySchema,
  CommitBacklogDraftSchema,
} from '@/lib/ai/po-agent';

const validTask = {
  tempId: 't-1',
  title: 'Task válida',
  description: 'Detalle',
  priority: 'medium',
  storyPoints: 2,
  estimatedHours: 1,
};

function story(tasks: unknown[] | undefined): Record<string, unknown> {
  return {
    tempId: 'us-1',
    title: 'Historia con tasks opcionales',
    description: 'Descripción',
    acceptanceCriteria: ['Criterio verificable'],
    storyPoints: 3,
    priority: 'high',
    ...(tasks === undefined ? {} : { tasks }),
  };
}

function draft(userStory: Record<string, unknown>): Record<string, unknown> {
  return {
    sprintGoal: 'Entregar historias con tasks opcionales.',
    epics: [
      {
        tempId: 'ep-1',
        title: 'Épica',
        description: 'Descripción',
        color: '#FFDE59',
        userStories: [userStory],
      },
    ],
  };
}

describe('BacklogDraftStorySchema: tasks opcionales', () => {
  it('accepts tasks: [] keeping the property present', () => {
    const parsed = BacklogDraftStorySchema.parse(story([]));
    expect(parsed.tasks).toEqual([]);
  });

  it('accepts a valid task and keeps individual validation', () => {
    const parsed = BacklogDraftStorySchema.parse(story([validTask]));
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.tasks[0].estimatedMinutes).toBe(60);
  });

  it('rejects an invalid task', () => {
    expect(() =>
      BacklogDraftStorySchema.parse(story([{ ...validTask, storyPoints: 4 }]))
    ).toThrow();
  });

  it('rejects a story without the tasks property', () => {
    expect(() => BacklogDraftStorySchema.parse(story(undefined))).toThrow();
  });

  it('keeps story and epic validation', () => {
    expect(() =>
      BacklogDraftStorySchema.parse({ ...story([]), storyPoints: 4 })
    ).toThrow();
    expect(() =>
      BacklogDraftSchema.parse({
        ...draft(story([])),
        epics: [],
      })
    ).toThrow();
  });
});

describe('CommitBacklogDraftSchema: tasks opcionales', () => {
  it('accepts tasks: [] keeping the property present', () => {
    const parsed = CommitBacklogDraftSchema.parse(draft(story([])));
    expect(parsed.epics[0].userStories[0].tasks).toEqual([]);
  });

  it('accepts a valid task and keeps individual validation', () => {
    const parsed = CommitBacklogDraftSchema.parse(draft(story([validTask])));
    expect(parsed.epics[0].userStories[0].tasks).toHaveLength(1);
  });

  it('rejects an invalid task', () => {
    expect(() =>
      CommitBacklogDraftSchema.parse(
        draft(story([{ ...validTask, storyPoints: 0 }]))
      )
    ).toThrow();
  });

  it('rejects a story without the tasks property', () => {
    expect(() =>
      CommitBacklogDraftSchema.parse(draft(story(undefined)))
    ).toThrow();
  });

  it('keeps story and epic validation', () => {
    expect(() =>
      CommitBacklogDraftSchema.parse(draft({ ...story([]), title: '' }))
    ).toThrow();
    expect(() =>
      CommitBacklogDraftSchema.parse({ ...draft(story([])), epics: [] })
    ).toThrow();
  });
});
