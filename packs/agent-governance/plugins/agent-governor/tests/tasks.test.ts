import { describe, expect, test } from 'claude-code/testing'
import { emptyTasks, taskReducer, type TaskList } from '../src/models/tasks.ts'
import { bandModel } from '../src/ui/organisms/ProgressBand.ts'

const create = (l: TaskList, subject: string) => taskReducer(l, 'TaskCreate', { subject })
const update = (l: TaskList, input: Record<string, unknown>) => taskReducer(l, 'TaskUpdate', input)

describe('per-task progress', () => {
  test('metadata.progress "done/total" sets the step and the ratio', () => {
    let l = create(emptyTasks(), 'Review ORION-1')
    l = update(l, { taskId: '1', status: 'in_progress', metadata: { progress: '3/5' } })
    expect(l.items[0].step).toBe('3/5')
    expect(l.items[0].ratio).toBe(0.6)
  })
  test('object and fraction forms are accepted, garbage is ignored', () => {
    let l = create(create(create(emptyTasks(), 'a'), 'b'), 'c')
    l = update(l, { taskId: '1', metadata: { progress: { done: 1, total: 4 } } })
    l = update(l, { taskId: '2', metadata: { progress: 0.5 } })
    l = update(l, { taskId: '3', metadata: { progress: 'soon' } })
    expect(l.items[0].ratio).toBe(0.25)
    expect(l.items[1].ratio).toBe(0.5)
    expect(l.items[2].ratio).toBeUndefined()
  })
  test('a progress update without metadata keeps the previous step', () => {
    let l = create(emptyTasks(), 'a')
    l = update(l, { taskId: '1', metadata: { progress: '2/4' } })
    l = update(l, { taskId: '1', status: 'in_progress' })
    expect(l.items[0].step).toBe('2/4')
  })
  test('a completed task is full', () => {
    let l = create(emptyTasks(), 'a')
    l = update(l, { taskId: '1', metadata: { progress: '1/3' } })
    l = update(l, { taskId: '1', status: 'completed' })
    expect(l.items[0].ratio).toBe(1)
  })
  test('the band lists every task in progress with its own bar, at most five', () => {
    let l = emptyTasks()
    for (let i = 1; i <= 7; i++) l = create(l, `T${i}`)
    for (let i = 1; i <= 6; i++) l = update(l, { taskId: String(i), status: 'in_progress', metadata: { progress: `${i}/10` } })
    l = update(l, { taskId: '7', status: 'completed' })
    const m = bandModel(l, null)!
    expect(m.done).toBe(1)
    expect(m.rows.length).toBe(5)
    expect(m.rows[0]).toEqual({ subject: 'T1', ratio: 0.1, step: '1/10' })
    expect(m.more).toBe(1)
  })
  test('a task in progress without a step still gets a row, with no ratio', () => {
    let l = create(emptyTasks(), 'a')
    l = update(l, { taskId: '1', status: 'in_progress' })
    expect(bandModel(l, null)!.rows).toEqual([{ subject: 'a', ratio: undefined, step: undefined }])
  })
})
