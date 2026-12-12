/**
 * 슬라임 3마리와 이슬 구슬 3개를 모으는 짧은 의뢰.
 * 상태 전이는 Veilspire (MIT) QuestSystem 의 none → active → done 흐름을 따른다.
 * https://github.com/Lunaneco/veilspire @ 4f18423d1cc718014357b4a5de1e142c4f40c41d
 */

export const QUEST_KILLS = 3;
export const QUEST_ITEMS = 3;

export function createQuest() {
  return {
    phase: 'offer',
    kills: 0,
    items: 0,
    needKills: QUEST_KILLS,
    needItems: QUEST_ITEMS,
  };
}

function goalsMet(quest) {
  return quest.kills >= quest.needKills && quest.items >= quest.needItems;
}

export function acceptQuest(quest) {
  if (quest.phase !== 'offer') return quest;
  quest.phase = goalsMet(quest) ? 'turnin' : 'active';
  return quest;
}

export function registerKill(quest) {
  quest.kills = Math.min(quest.needKills, quest.kills + 1);
  if (quest.phase === 'active' && goalsMet(quest)) quest.phase = 'turnin';
  return quest;
}

export function registerItem(quest) {
  quest.items = Math.min(quest.needItems, quest.items + 1);
  if (quest.phase === 'active' && goalsMet(quest)) quest.phase = 'turnin';
  return quest;
}

export function turnInQuest(quest) {
  if (quest.phase === 'turnin') quest.phase = 'done';
  return quest;
}

export function questLabel(quest) {
  if (quest.phase === 'offer') return '의뢰: 장로와 이야기하기';
  if (quest.phase === 'done') return '의뢰 완료 · 골짜기가 잠잠합니다';
  if (quest.phase === 'turnin') return '의뢰: 장로에게 돌아가기';
  return `의뢰: 슬라임 ${quest.kills}/${quest.needKills} · 이슬 구슬 ${quest.items}/${quest.needItems}`;
}
