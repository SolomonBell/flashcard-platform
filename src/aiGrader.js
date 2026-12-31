import { requestAI } from './aiRequest.js';
import { getCurrentUser } from './authStore.js';

const cache = new Map();
export async function gradeLongAnswer({promptFront,expectedAnswer,userAnswer}) {
  const fields = [promptFront,expectedAnswer,userAnswer].map(s => s.trim().replace(/\s+/g,' '));
  if (!fields[1] || !fields[2]) throw Error('Please provide an answer.');
  if (fields[1] === fields[2]) return {correct:true, feedback:''};
  const key = JSON.stringify([getCurrentUser()?.id,...fields]);
  if (cache.has(key)) return cache.get(key);
  const result = await requestAI('grade',{promptFront,expectedAnswer,userAnswer});
  if (typeof result.correct !== 'boolean') throw Error('AI did not return a valid grade.');
  if (cache.size >= 128) cache.delete(cache.keys().next().value);
  cache.set(key,result);
  return result;
}
