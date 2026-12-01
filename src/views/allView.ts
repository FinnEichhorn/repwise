import { allExercisesList } from './all';
import { loadAll } from './parts';
import type { View } from './view';

export async function allView(): Promise<View> {
  return { title: 'All exercises', back: { name: 'home' }, body: allExercisesList(await loadAll()) };
}
