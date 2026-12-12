import { defineConfig } from 'vite';

/**
 * base './' 이면 dist를 하위 경로나 정적 호스트 어디에 두어도
 * JS·모델·HDR 주소가 페이지 기준으로 풀린다.
 * 개발 서버(Vite 6+)도 상대 base를 지원한다.
 */
export default defineConfig({
  base: './',
});
