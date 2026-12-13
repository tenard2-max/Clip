/**
 * Android 뒤로 가기.
 * 캐릭터 선택 창이 열려 있으면 창만 닫고,
 * 미니게임 중이면 대장간으로 돌아오고,
 * 그 외에는 네이티브가 앱을 종료한다.
 */
export function resolveAndroidBack({ modalOpen = false, inGame = false } = {}) {
  if (modalOpen) return 'close-modal';
  if (inGame) return 'leave-game';
  return 'exit';
}

export function installAndroidBackButton({ isModalOpen, inGame, closeModal, leaveGame } = {}) {
  const handler = () => {
    try {
      const decision = resolveAndroidBack({
        modalOpen: Boolean(isModalOpen?.()),
        inGame: Boolean(inGame?.()),
      });
      if (decision === 'close-modal') {
        closeModal?.();
        return true;
      }
      if (decision === 'leave-game') {
        leaveGame?.();
        return true;
      }
      return false;
    } catch (err) {
      console.warn('[native] back', err);
      return false;
    }
  };
  globalThis.__armoryOnBack = handler;
  return handler;
}
