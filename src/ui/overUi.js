// 달콤 바삭 호떡 타이쿤 — v10: 결과 오버레이 · 일일 정산서 · 업그레이드 상점 모달 (ui.js 에서 분리)
import { fmtWon, clamp, UPGRADES, UPGRADE_ORDER, AI, starsOf, SIM_DAY_MS, STAFF, staffInfo, staffNext, staffWage, ING, ING_ORDER, NEW_MENU, bestMenuOf, MULTI_RULES, RACE_TARGET, SURVIVAL_HEARTS, upgLv, upgNext, upgLevelInfo, EXTRA_TITLES, FRANCHISE_BANK, FRANCHISE_TITLE, FRANCHISE_ID } from '../config.js';
import { S, el } from '../state.js';
import { SPOTS } from '../game/extras.js';
import * as engine from '../game/engine.js';
import * as SFX from '../audio/sfx.js';
import * as RoomNet from '../net/room.js';
import * as Lobby from '../net/lobby.js';
import * as ExtrasUi from './extrasUi.js';

let D = null;   // deps: { showScreen, startSolo, startAi, startSim, syncSroom, renderRoom, renderLobby, toast }
let countHideT = 0;

function enc(s) { return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ================= 오버레이 =================
export function showOver(result) {
  const pause = document.getElementById('pPause'); if (pause) pause.hidden = true;
  const isSolo = result.mode === 'solo';
  const isSim = result.outcome === 'sim';
  el.pOver.hidden = false;
  el.pOver.classList.remove('win', 'lose', 'settle');
  ExtrasUi.renderSettleExtras(isSim);
  let title = '영업 종료', sub = '';
  if (isSim) {
    const st = result.settle || {};
    el.pOver.classList.add('settle');
    title = '📊 일일 정산서 — ' + (result.day || 1) + '일차';
    const where = SPOTS[st.spot] && st.spot !== 'alley' ? SPOTS[st.spot].name : '영통 호떡 골목';
    sub = where + ' · 하루 영업 결과 (순수익 ' + fmtWon(result.net || 0) + '원)';
    el.overTitle.textContent = title;
    el.overSub.textContent = sub;
    el.overBest.textContent = '★ ' + (st.stars != null ? Number(st.stars).toFixed(1) : starsOf(S.sim.rep).toFixed(1)) + ' 단골 평판 · 누적 순수익 ' + fmtWon(st.bank != null ? st.bank : S.sim.bank) + '원';
    const evName = st.eventName || (S.simEvent && S.simEvent.name) || '';
    // v24: 오늘의 효자 메뉴 (맛별 판매 개수/매출 집계 — 가장 많이 팔린 맛, 동률이면 매출 기준)
    const byIng = st.byIng || (S.stats && S.stats.byIng) || {};
    const best = st.bestIng || bestMenuOf(byIng);
    const bestMenuTxt = best && ING[best.ing]
      ? (ING[best.ing].emoji + ' ' + ING[best.ing].name + ' 호떡 ' + best.sold + '개 · ' + fmtWon(best.revenue) + '원')
      : '아직 판매 없음';
    const ingSaleTxt = [...ING_ORDER, ...NEW_MENU].filter((id) => byIng[id] && byIng[id].sold > 0)
      .map((id) => ING[id].emoji + ' ' + byIng[id].sold).join(' · ');
    // v11: 알바 일당(하루치)은 '오늘의 순수익' 바로 위에서 차감 항목으로 보여 준다
    const rows = [
      { label: '총 매출', value: fmtWon(st.gross || 0) + '원' },
      { label: '− 재료·기름 원가', value: '−' + fmtWon((st.ingCost || 0) + (st.oilCost || 0)) + '원' },
      { label: '− 폐기(탄 호떡) 손실', value: '−' + fmtWon(st.waste || 0) + '원' },
      { label: '+ 단골 팁' + (st.goalBonus ? ' (목표 보너스 포함)' : ''), value: '+' + fmtWon(st.tips || 0) + '원' },
      { label: '− 알바 일당', value: '−' + fmtWon(st.wage || 0) + '원' + (st.staffLevel ? '' : ' (미고용)'), id: 'staffWageRow', cls: 'staffwage' },
      { label: '오늘의 순수익', value: fmtWon(st.net != null ? st.net : (result.net || 0)) + '원', cls: 'net' },
      { label: '🎯 오늘의 목표 순수익', value: fmtWon(st.goal || 0) + '원 · ' + (st.goalMet ? '✅ 달성! 보너스 +' + fmtWon(st.goalBonus || 0) + '원 · 평판 +' + (st.goalRepBonus || 0) : '미달성'), id: 'simGoalRow', cls: st.goalMet ? 'goalmet' : 'goalmiss' },
      { label: '🏆 오늘의 효자 메뉴', value: bestMenuTxt + (ingSaleTxt ? ' (' + ingSaleTxt + ')' : ''), id: 'bestMenuRow' },
      { label: '누적 순수익', value: fmtWon(st.bank != null ? st.bank : S.sim.bank) + '원', id: 'simBankRow' },
      { label: '단골 평판', value: '★ ' + (st.stars != null ? Number(st.stars).toFixed(1) : starsOf(S.sim.rep).toFixed(1)) + ' (+' + (st.repGain || 0) + ')' },
      { label: '완료한 호떡', value: (st.served || 0) + '개 (완벽 ' + (st.perfect || 0) + ')' },
      { label: '🧑‍🍳 알바 서빙', value: (st.staffServed || 0) + '건' + (st.staffLevel ? ' · ' + (st.staffName || '알바') + (st.staffGreets ? ' · 인사 ' + st.staffGreets + '회' : '') : ' (미고용)'), id: 'staffServedRow', cls: 'staffserve' },
      { label: '👑 VIP 단골 · ✨ 특제 토핑', value: (st.vipServed || 0) + '명 서빙 · ' + (st.specialMatched || 0) + '회 성공' },
      { label: '탄 호떡 · 버림', value: (st.burnt || 0) + '개 · ' + (st.discarded || 0) + '개' },
      { label: '화재 진화 · 방해요소 퇴치', value: (st.firesOut || 0) + ' / ' + ((st.pestsCaught || 0) + (st.gustsClosed || 0)) + '회' },
      { label: '손님 인사', value: (st.greets || 0) + '회' },
    ];
    if (st.regularsServed || st.daliaServed) rows.push({ label: '❤️ 이름 있는 손님', value: '단골 ' + (st.regularsServed || 0) + '명' + (st.daliaServed ? ' · 🐻 달리아 다녀감' : '') });
    if (evName) rows.push({ label: '오늘의 이벤트', value: evName });
    el.overStats.innerHTML = rows.map((r) => `<li class="${r.cls || ''}"${r.id ? ` id="${r.id}"` : ''}><span>${r.label}</span><b>${r.value}</b></li>`).join('');
    // v29: 🏢 2호점 오픈! — 누적 순수익 50,000원 달성 또는 전체 업그레이드 완료 시 프랜차이즈 축하 배너
    renderFranchiseBanner(st);
    el.overStats.classList.add('settleRows');
    if (el.simShop) el.simShop.hidden = false;
    renderSimShop();
    el.btnEndless.hidden = true;
    el.btnAgain.hidden = false;
    el.btnAgain.textContent = '다음 영업일 시작 →';
    el.btnMenu.textContent = '처음으로';
    renderMissionBox();
    return;
  }
  el.overStats.classList.remove('settleRows');
  if (el.simShop) el.simShop.hidden = true;
  if (el.franchiseBanner) el.franchiseBanner.hidden = true;
  // v28: 멀티 대결 모드별 결과 문구 — duel / race / coop / survival
  const isMulti = result.mode === 'multi';
  const mRule = isMulti ? (MULTI_RULES[result.rule] ? result.rule : 'duel') : '';
  if (result.outcome === 'win') { title = '🏆 승리!'; el.pOver.classList.add('win');
    if (isMulti && mRule === 'coop') {
      title = '🤝 협동 성공!';
      sub = '팀 합산 순수익 ' + fmtWon(result.teamNet != null ? result.teamNet : (result.oppNet || 0)) + '원 · 팀 목표 ' + fmtWon(result.coopTarget || 0) + '원 달성! 다 같이 해냈어요 🎉';
    } else if (isMulti && mRule === 'survival') {
      title = '🏆 최후의 생존자!';
      sub = result.timeUp
        ? '제한 시간 종료! 살아남은 사장님 중 순수익 1위 — ' + fmtWon(result.net || 0) + '원 vs ' + fmtWon(result.oppNet || 0) + '원 · 우리 트럭 승리! 🎉'
        : '❤️ 하트 ' + (result.hearts != null ? result.hearts : 0) + '개를 지키고 마지막까지 살아남았어요! 우승! 🎉';
    } else if (isMulti && mRule === 'race') {
      title = '🏁 결승선 통과!';
      sub = '목표 순수익 ' + fmtWon(result.netTarget || RACE_TARGET) + '원을 가장 먼저 달성했어요! 우승! 🎉';
    } else {
      sub = result.mode === 'multi' ? '목표 순수익을 먼저 달성했어요! 친구 트럭을 눌렀습니다 🎉' : '맞은편 AI 트럭을 이겼어요! 🎉';
      if (result.timeUp) sub = '제한 시간 종료! 순수익 ' + fmtWon(result.net || 0) + '원 vs 상대 ' + fmtWon(result.oppNet || 0) + '원 — 우리 트럭 승리! 🎉';
    }
  } else if (result.outcome === 'lose') { title = '😵 패배…'; el.pOver.classList.add('lose');
    if (isMulti && mRule === 'coop') {
      title = '😢 협동 목표 미달…';
      sub = '팀 합산 순수익 ' + fmtWon(result.teamNet || 0) + '원 / 팀 목표 ' + fmtWon(result.coopTarget || 0) + '원 — 아쉽게 시간이 다 됐어요!';
    } else if (isMulti && mRule === 'survival') {
      if (result.reason === 'dead') {
        title = '💀 탈락…';
        const lastH = (result.heartLog || []).slice(-1)[0];
        const why = lastH ? (lastH.reason === 'leave' ? '손님이 기다리다 떠나서' : '호떡을 태워 폐기해서') : '';
        sub = '하트를 모두 잃었어요' + (why ? ' (' + why + ' 마지막 하트 소진)' : '') + ' — 다음엔 끝까지 살아남아요!';
      } else if (result.reason === 'allDead') {
        title = '😵 모두 탈락…'; sub = '모두 하트를 잃었어요 — 이번 판은 승자 없이 끝났어요';
      } else if (result.reason === 'opp') {
        sub = `${result.winner || '상대'}님이 최후의 생존자로 우승했어요`;
      } else if (result.reason === 'time') {
        sub = '제한 시간 종료! 순수익 ' + fmtWon(result.net || 0) + '원 vs ' + (result.winner || '상대') + ' ' + fmtWon(result.oppNet || 0) + '원';
      } else sub = '아쉽게 졌어요! 다시 도전!';
    } else if (isMulti && mRule === 'race') {
      if (result.reason === 'opp') sub = `${result.winner || '상대'}님이 먼저 목표 순수익 ${fmtWon(RACE_TARGET)}원을 달성했어요`;
      else if (result.reason === 'allDead') sub = '모두 탈락해 승자가 없어요';
      else sub = '아쉽게 졌어요! 다시 도전!';
    } else {
      if (result.reason === 'opp') sub = `${result.winner || '상대'}님이 먼저 목표 순수익을 달성했어요`;
      else if (result.reason === 'time') sub = '제한 시간 종료! 순수익 ' + fmtWon(result.net || 0) + '원 vs ' + (result.winner || '상대') + ' ' + fmtWon(result.oppNet || 0) + '원';
      else sub = '아쉽게 졌어요! 다시 도전!';
    }
  }
  else if (result.outcome === 'draw') { title = '🤝 무승부!';
    sub = '제한 시간 종료! 순수익 ' + fmtWon(result.net || 0) + '원으로 동점이에요 — 다시 한 판?'; }
  if (result.reason === 'forfeit') sub = '다른 사장님들이 모두 나가서 우리 트럭이 승리했어요';
  if (result.outcome === 'solo') { title = '🎉 목표 달성!'; el.pOver.classList.add('win');
    sub = `${(result.elapsed / 1000).toFixed(1)}초 만에 30,000원 달성!`; }
  else if (result.outcome === 'quit') { sub = '영업을 마쳤어요. 수고했어요!'; }
  el.overTitle.textContent = title;
  el.overSub.textContent = sub;
  el.overBest.textContent = isSolo && result.outcome === 'solo'
    ? (result.newRecord ? `🏅 신기록! 3만원 최단 ${(result.bestTime / 1000).toFixed(1)}초` : `최단 기록 ${(result.bestTime / 1000).toFixed(1)}초`) : '';
  const st = result.stats || {};
  const duel = result.mode === 'ai' || result.mode === 'multi';
  const rows = [];
  if (duel) {
    if (isMulti && mRule === 'coop') {
      rows.push(['🤝 팀 합산 순수익', fmtWon(result.teamNet != null ? result.teamNet : (result.oppNet || 0)) + '원']);
      rows.push(['🎯 팀 목표 (인원수 × 20,000원)', fmtWon(result.coopTarget || 0) + '원 · ' + (result.outcome === 'win' ? '✅ 달성!' : '미달')]);
    } else if (isMulti && mRule === 'survival') {
      const hl = result.heartLog || [];
      const leaveN = hl.filter((x) => x.reason === 'leave').length, burnN = hl.filter((x) => x.reason !== 'leave').length;
      rows.push(['❤️ 남은 하트', (result.hearts != null ? result.hearts : 0) + ' / ' + (result.heartsMax || SURVIVAL_HEARTS)]);
      rows.push(['💔 잃은 하트', '손님 이탈 ' + leaveN + ' · 호떡 폐기 ' + burnN]);
    } else if (isMulti && mRule === 'race') {
      rows.push(['🏁 레이스 목표', fmtWon(result.netTarget || RACE_TARGET) + '원 선착순']);
    }
    rows.push(['🏆 최종 순수익', fmtWon(result.net || 0) + '원']);
    rows.push(['총 매출 − 원가·폐기 + 팁', fmtWon(result.ledger.gross) + ' − ' + fmtWon(result.ledger.ingCost + result.ledger.oilCost + result.ledger.waste) + ' + ' + fmtWon(result.ledger.tips) + '원']);
  }
  rows.push(['최종 매출', fmtWon(result.money) + '원']);
  rows.push(['완료한 호떡', st.served + '개 (완벽 ' + (st.perfect || 0) + ')']);
  rows.push(['최고 콤보', (result.combo || 0) + '콤보']);
  rows.push(['빠른 서빙 팁', (st.fastServes || 0) + '회']);
  rows.push(['최고 단가', fmtWon(st.bestServe || 0) + '원']);
  rows.push(['탄 호떡', (st.burnt || 0) + '개 (버림 ' + (st.discarded || 0) + ')']);
  rows.push(['기름 붓기 · 바삭 보너스', (st.oilPours || 0) + '회 · ' + (st.crisp || 0) + '개']);
  if (duel && !(isMulti && mRule === 'coop')) rows.push(['방해 공격 발사/피격', (st.attacksOut || 0) + ' / ' + (st.attacksIn || 0) + ((st.attackBlocked || 0) ? ' (🛡️ 차단 ' + st.attackBlocked + ')' : '')]);
  if (duel) rows.push(['화재 진화 · 방해요소 퇴치 · 시식', (st.firesOut || 0) + ' · ' + ((st.pestsCaught || 0) + (st.gustsClosed || 0)) + ' · ' + (st.samples || 0)]);
  if (isSolo) rows.push(['최고 기록', `최단 ${S.best.bestTime ? (S.best.bestTime / 1000).toFixed(1) + '초' : '-'} · 최고 매출 ${fmtWon(S.best.bestRevenue || 0)}원`]);
  // 멀티: 전체 순위 (방장이 모은 최종 점수, 없으면 내 화면 기준)
  if (isMulti) {
    const myId = result.myId || S.myId;
    const rank = (result.rank || [{ id: myId, n: S.name || '나', m: result.net || 0, alive: !S.dead }]
      .concat((S.others || []).map((o) => ({ id: o.id, n: o.n, m: o.m || 0, alive: o.alive !== false }))))
      .slice().sort((a, b) => (b.alive - a.alive) || (b.m - a.m));
    let place = 0, prev = null;
    rows.unshift(...rank.map((p, i) => {
      const key = p.alive + ':' + p.m; if (key !== prev) { place = i + 1; prev = key; }
      return [(['🥇', '🥈', '🥉'][place - 1] || place + '위') + ' ' + enc(p.n) + (p.id === myId ? ' (나)' : '') + (mRule === 'survival' && !p.alive ? ' 💀' : ''), fmtWon(p.m) + '원'];
    }));
  }
  el.overStats.innerHTML = rows.map((r) => `<li><span>${r[0]}</span><b>${r[1]}</b></li>`).join('');
  el.btnEndless.hidden = !(isSolo && result.outcome === 'solo');
  el.btnAgain.hidden = false;
  el.btnAgain.textContent = S.mode === 'multi' ? '🔁 한 판 더' : '한 판 더';
  el.btnMenu.textContent = '처음으로';
  renderMissionBox();
}

// v29: 🏢 2호점 오픈! 프랜차이즈 축하 배너
function renderFranchiseBanner(st) {
  const b = el.franchiseBanner || document.getElementById('franchiseBanner');
  if (!b) return;
  const on = !!(st && st.franchise);
  b.hidden = !on;
  if (!on) return;
  b.dataset.new = st.franchiseNew ? '1' : '';
  b.classList.toggle('new', !!st.franchiseNew);
  b.innerHTML = `<span class="fb-emoji">🏢</span><span class="fb-txt"><b>${st.franchiseNew ? '2호점 오픈!' : '2호점 영업 중!'}</b>` +
    `<small>${st.franchiseNew ? '프랜차이즈 달성 — 칭호 ' + enc(FRANCHISE_TITLE) + ' 획득! 🎉' : '칭호 ' + enc(FRANCHISE_TITLE) + ' · 누적 순수익 ' + fmtWon(Math.max(FRANCHISE_BANK, st.bank || 0)) + '원 돌파'}</small></span>`;
}

// v29: 구매 직후 2호점 달성 배너 즉시 갱신 (상점에서 전체 업그레이드 완료 시)
export function refreshFranchise() {
  if (S.mode !== 'sim' || !S.sim) return;
  const st = { franchise: !!S.sim.franchise, franchiseNew: !!S.franchiseNew, bank: S.sim.bank || 0 };
  if (S.result && S.result.settle) { S.result.settle.franchise = st.franchise; S.result.settle.franchiseNew = st.franchiseNew; }
  renderFranchiseBanner(st);
  try { renderMissionBox(); } catch (e) {}
}

// v18: 장사 미션 · 달성 칭호 — 결과·일일 정산서 아래에 깔끔하게 표시(진행도 · 완료 · 보유 칭호)
function renderMissionBox() {
  const box = document.getElementById('missionBox');
  if (!box) return;
  const ms = engine.missionState();
  const titleName = (id) => { const f = ms.list.find((x) => x.id === id); return f ? f.title : (EXTRA_TITLES[id] || ''); };
  const titles = ms.titles.map(titleName).filter(Boolean);
  const items = ms.list.map((m) => `<li class="ms ${m.done ? 'done' : (m.failed ? 'failed' : '')}" data-ms="${enc(m.id)}">` +
    `<span class="msi">${m.done ? '✅' : (m.failed ? '💥' : '⬜')}</span>` +
    `<span class="msn"><b>${enc(m.emoji)} ${enc(m.name)}</b><small>${enc(m.desc)}${m.failed ? ' · 폐기 발생!' : ''}</small></span>` +
    `<span class="msp">${m.progress}/${m.goal}</span>` +
    `${m.done ? `<span class="mst">🏅 ${enc(m.title)}</span>` : ''}</li>`).join('');
  const fran = ms.titles.includes(FRANCHISE_ID) ? `<span class="msf">🏢 2호점 오픈 달성 — ${enc(FRANCHISE_TITLE)}</span>` : '';
  box.innerHTML = `<div class="mshead"><span>🏅 장사 미션</span><b>${ms.doneCount}/${ms.total} 달성${ms.doneCount === ms.total ? ' · 🏆 올 클리어!' : ''}</b></div>` +
    (fran ? `<div class="msfran">${fran}</div>` : '') +
    `<div class="mstitles">${titles.length ? '내 칭호: ' + titles.map(enc).join(' · ') : '아직 칭호가 없어요 — 미션을 달성해 칭호를 모아 보세요!'}</div>` +
    `<ul>${items}</ul>`;
  box.hidden = false;
}

// 6차: 일일 정산서 트럭 업그레이드 상점 렌더 (v10: 고구마 → v29: 13종 — 트럭 3D 3종 · 프리미엄 신메뉴 2종 · 더블 누르개/자동 기름 · 매니저 승급 · 장비 Lv.1~3)
export function renderSimShop() {
  if (!el.simShopList) return;
  const bank = S.sim.bank || 0;
  if (el.simBank) el.simBank.textContent = '누적 순수익 ' + fmtWon(bank) + '원';
  const row = document.getElementById('simBankRow');
  if (row) { const b = row.querySelector('b'); if (b) b.textContent = fmtWon(bank) + '원'; }
  el.simShopList.innerHTML = UPGRADE_ORDER.map((id) => {
    const u = UPGRADES[id];
    if (id === 'staff') {
      // v11: 알바생 레벨제 — 0 고용(3,500원) → 1 → 2 승급(5,500원) → v29: 3 매니저 승급(9,000원)
      const lv = Math.max(0, Math.min(STAFF.maxLevel, Math.round(Number(S.sim.staff) || 0)));
      const next = staffNext(lv);
      const cur = staffInfo(lv);
      const maxed = !next;
      const can = !maxed && bank >= next.cost;
      const name = maxed ? (cur.emoji + ' ' + cur.name + ' (매니저 · 최고 단계)') : next.title;
      const desc = maxed ? (cur.desc || cur.short) : next.desc;
      const label = maxed ? '최고 단계' : (fmtWon(next.cost) + (lv === 0 ? '원 고용' : '원 승급'));
      const badge = lv > 0 ? `<span class="slv">Lv.${lv} ${enc(cur.name)}</span>` : '';
      const cls = maxed ? 'owned' : (lv > 0 ? 'owned partial' : '');
      return `<li class="${cls}" data-upg="staff" data-level="${lv}"><span class="ue">${next ? next.emoji : cur.emoji}</span>` +
        `<span class="ut"><b>${enc(name)}${badge ? ' ' + badge : ''}</b><small>${enc(desc)}</small></span>` +
        `<button class="ubuy" type="button" data-upg="staff" data-level="${lv}" ${maxed || !can ? 'disabled' : ''}>${label}</button></li>`;
    }
    const lv = upgLv(S.sim.upg, id);
    const max = u.maxLevel || 1;
    const next = upgNext(id, lv);
    const cur = upgLevelInfo(id, lv);
    const maxed = !next;
    const can = !maxed && bank >= next.cost;
    const multi = max > 1;
    const name = maxed ? (cur ? cur.name || u.name : u.name) : (next.name || u.name);
    const desc = maxed ? (cur ? cur.desc || u.desc : u.desc) : (next.desc || u.desc);
    const label = maxed ? (multi ? '최고 단계' : '보유 중') : (fmtWon(next.cost) + (lv === 0 ? '원 구매' : '원 강화'));
    const badge = lv > 0 ? `<span class="slv">Lv.${lv}${multi ? '/' + max : ''}</span>` : '';
    const extraCls = (id === 'choco' || id === 'icecream') ? ' premium' : ((id === 'stove' || id === 'neon' || id === 'stand' || id === 'double' || id === 'autooil') ? ' late' : '');
    const cls = (maxed ? 'owned' : (lv > 0 ? 'owned partial' : '')) + extraCls;
    return `<li class="${cls}" data-upg="${id}" data-level="${lv}"><span class="ue">${u.emoji}</span>` +
      `<span class="ut"><b>${enc(name)}${badge ? ' ' + badge : ''}</b><small>${enc(desc)}</small></span>` +
      `<button class="ubuy" type="button" data-upg="${id}" data-level="${lv}" ${maxed || !can ? 'disabled' : ''}>${label}</button></li>`;
  }).join('');
}

export function hideOver() { el.pOver.hidden = true; if (el.franchiseBanner) el.franchiseBanner.hidden = true; }

export function againFromOver() {
  if (S.mode === 'multi' && RoomNet.ROOM.isHost && RoomNet.hostMatchBusy()) { D.toast('다른 사장님들이 아직 장사 중이에요. 끝나면 눌러 주세요', 'info'); return; }
  el.pOver.hidden = true;
  if (S.mode === 'sim') { engine.advanceSimDay(); D.startSim(); return; }
  if (S.mode === 'multi') {
    if (RoomNet.ROOM.isHost) {
      RoomNet.hostResetForReplay();
      Lobby.publishLobby();
    } else {
      RoomNet.guestSetReady(true);   // 한 판 더 = 바로 준비 완료
    }
    D.syncSroom();
    S.phase = 'idle'; S.running = false;
    D.showScreen('room'); D.renderRoom();
    return;
  }
  if (S.mode === 'ai') D.startAi(S.diff); else D.startSolo();
}
export function toMenuFromOver() {
  el.pOver.hidden = true;
  if (el.franchiseBanner) el.franchiseBanner.hidden = true;
  if (S.mode === 'multi') { D.toast('로비로 돌아왔어요', 'info'); D.leaveToLobby(); return; }
  S.phase = 'idle'; S.running = false;
  SFX.stopSizzle();
  D.showScreen('lobby');
}

export function hideOverlayAll() { el.pOver.hidden = true; el.pCount.hidden = true; el.pHelp.hidden = true; el.pCreate.hidden = true; }

export function showCount(n) {
  clearTimeout(countHideT);
  if (n > 0) {
    el.pCount.hidden = false;
    el.cnt.textContent = String(n);
    el.cnt.style.animation = 'none'; void el.cnt.offsetWidth; el.cnt.style.animation = '';
  } else if (n === 0) {
    el.pCount.hidden = false;
    el.cnt.textContent = '시작!';
    countHideT = setTimeout(() => { el.pCount.hidden = true; }, 420);
  }
}

export function initOverUi(deps) { D = deps; }
