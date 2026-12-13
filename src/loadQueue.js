/** 한 번에 하나의 GLB 파싱만 돌리기 위한 줄. 앞 작업이 실패해도 다음은 진행한다. */
export function createQueue() {
  let tail = Promise.resolve();
  return function enqueue(task) {
    const run = tail.then(() => task(), () => task());
    tail = run.then(
      () => {},
      () => {},
    );
    return run;
  };
}
