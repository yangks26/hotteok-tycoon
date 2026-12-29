// 일시정지 시계 — 게임의 모든 시간은 performance.now() 기준이라, 멈춘 구간을 빼 주면
// 타이머·손님 인내심·굽기 게이지가 한꺼번에 그대로 멈춘다. (멀티에서는 상대 시간이 흐르므로 사용하지 않는다)
const real = performance.now.bind(performance);
let lag = 0, at = 0;
performance.now = () => (at || real()) - lag;
export function pauseClock() { if (!at) at = real(); }
export function resumeClock() { if (at) { lag += real() - at; at = 0; } }
export function clockPaused() { return !!at; }
