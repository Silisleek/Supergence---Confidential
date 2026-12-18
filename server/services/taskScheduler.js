import { TaskScheduler } from '../../client/scripts/task-scheduler.js';

export { TaskScheduler, createFixtureExecutor } from '../../client/scripts/task-scheduler.js';
export const taskScheduler = new TaskScheduler({ maxConcurrent: 2 });
export default taskScheduler;
