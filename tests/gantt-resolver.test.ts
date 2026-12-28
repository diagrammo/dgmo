import { describe, it, expect } from 'vitest';
import { resolveTaskName, isResolverError } from '../src/gantt/resolver';
import type { GanttTask } from '../src/gantt/types';

function makeTask(
  label: string,
  groupPath: string[] = [],
  id?: string
): GanttTask {
  return {
    id: id ?? `task_${label}`,
    label,
    duration: { amount: 10, unit: 'd' },
    uncertain: false,
    progress: null,
    isDefinition: true,
    dependencies: [],
    metadata: {},
    lineNumber: 1,
    groupPath,
  };
}

describe('gantt resolver', () => {
  describe('exact label match', () => {
    it('resolves unique task name', () => {
      const tasks = [makeTask('Deploy'), makeTask('Test')];
      const result = resolveTaskName('Deploy', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.label).toBe('Deploy');
      }
    });

    it('returns not_found for missing name', () => {
      const tasks = [makeTask('Deploy')];
      const result = resolveTaskName('Build', tasks);
      expect(isResolverError(result)).toBe(true);
      if (isResolverError(result)) {
        expect(result.kind).toBe('not_found');
        expect(result.message).toContain('No task found');
      }
    });

    it('returns ambiguous for duplicate names', () => {
      const tasks = [
        makeTask('Deploy', ['Backend'], 'task_1'),
        makeTask('Deploy', ['Frontend'], 'task_2'),
      ];
      const result = resolveTaskName('Deploy', tasks);
      expect(isResolverError(result)).toBe(true);
      if (isResolverError(result)) {
        expect(result.kind).toBe('ambiguous');
        expect(result.message).toContain('[Backend].Deploy');
        expect(result.message).toContain('[Frontend].Deploy');
      }
    });
  });

  describe('a bare group qualifier is not a reference (decision #110)', () => {
    it('Group.Task resolves nothing and names the bracketed rewrite', () => {
      const tasks = [
        makeTask('Deploy', ['Backend'], 'task_1'),
        makeTask('Deploy', ['Frontend'], 'task_2'),
      ];
      const result = resolveTaskName('Backend.Deploy', tasks);
      expect(isResolverError(result)).toBe(true);
      if (isResolverError(result)) {
        expect(result.kind).toBe('not_found');
        expect(result.fix).toContain("'[Backend].Deploy'");
      }
    });

    it('a bare name with a dot is one task label', () => {
      const tasks = [makeTask('v1.2 Release'), makeTask('Release', ['v1'])];
      const result = resolveTaskName('v1.2 Release', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.label).toBe('v1.2 Release');
      }
    });
  });

  describe('case sensitivity', () => {
    it('matches case-insensitively (Universal Name Handling)', () => {
      const tasks = [makeTask('Deploy')];
      const result = resolveTaskName('deploy', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.label).toBe('Deploy');
      }
    });
  });

  describe('whitespace handling', () => {
    it('trims whitespace from name', () => {
      const tasks = [makeTask('Deploy')];
      const result = resolveTaskName('  Deploy  ', tasks);
      expect(isResolverError(result)).toBe(false);
    });
  });

  describe('bracket syntax (AC 10)', () => {
    it('resolves [Group].Task as Group.Task', () => {
      const tasks = [
        makeTask('Deploy', ['Backend'], 'task_1'),
        makeTask('Deploy', ['Frontend'], 'task_2'),
      ];
      const result = resolveTaskName('[Backend].Deploy', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.groupPath).toEqual(['Backend']);
      }
    });

    it('resolves [Group.With.Dots].Task', () => {
      const tasks = [makeTask('Task A', ['U.S. Operations'], 'task_1')];
      const result = resolveTaskName('[U.S. Operations].Task A', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.label).toBe('Task A');
      }
    });

    it('resolves a nested path [Group].[Sub].Task', () => {
      const tasks = [
        makeTask('Deploy', ['Backend', 'API'], 'task_1'),
        makeTask('Deploy', ['Frontend', 'API'], 'task_2'),
      ];
      const result = resolveTaskName('[Backend].[API].Deploy', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.id).toBe('task_1');
      }
    });

    it('resolves the outer group alone when it is enough', () => {
      const tasks = [
        makeTask('Deploy', ['Backend', 'API'], 'task_1'),
        makeTask('Deploy', ['Frontend', 'API'], 'task_2'),
      ];
      const result = resolveTaskName('[Backend].Deploy', tasks);
      expect(isResolverError(result)).toBe(false);
      if (!isResolverError(result)) {
        expect(result.task.id).toBe('task_1');
      }
    });

    it('[Group].Task takes the task label whole, dots and all', () => {
      const tasks = [makeTask('v1.2 Release', ['Ship'], 'task_1')];
      const result = resolveTaskName('[Ship].v1.2 Release', tasks);
      expect(isResolverError(result)).toBe(false);
    });
  });
});
