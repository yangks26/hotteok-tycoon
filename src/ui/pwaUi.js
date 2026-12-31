// 달콤 바삭 호떡 타이쿤 — v12: PWA 앱 설치 버튼 · 홈 화면에 추가 안내 (iOS Safari / Android Chrome·삼성 인터넷 / 데스크톱)
//  · 로비 #btnInstall 한 버튼으로: Android·Chromium 은 beforeinstallprompt 를 잡아 네이티브 설치 프롬프트(.prompt()),
//    iOS·미지원·인앱 브라우저는 2단계 안내 모달(#pInstall), 이미 standalone(설치 앱)으로 실행 중이면 "이미 앱으로 실행 중" 표시.
//  · 로그는 S.pwaLog 에 남긴다(테스트 훅 __ht.pwa · __ht.pwaLog).
import { S } from '../state.js';

let E = {};
let hooks = { sfxUi: () => {} };
let deferred = null;      // beforeinstallprompt 이벤트
let installed = false;    // appinstalled 를 받았거나 prompt() 결과가 accepted
let modalKind = '';       // '' | 'ios' | 'ios-inapp' | 'android' | 'android-inapp' | 'desktop' | 'desktop-inapp'
let lastChoice = '';      // 'accepted' | 'dismissed' | ''
let notice = '';          // 설치 직후/취소 안내 한 줄(다음 동작까지 표시)
let bound = false;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtStep = (t) => esc(t).replace(/□↑/g, '<span class="shareic">□↑</span>').replace(/“([^”]+)”/g, '<b class="hl">“$1”</b>');

function log(type, extra) {
  try {
    if (!Array.isArray(S.pwaLog)) S.pwaLog = [];
    S.pwaLog.push(Object.assign({ type, t: Math.round((typeof performance !== 'undefined' ? performance.now() : 0)) }, extra || {}));
    if (S.pwaLog.length > 80) S.pwaLog.shift();
  } catch (e) {}
}

export function env() {
  const nav = (typeof navigator !== 'undefined' && navigator) || {};
  const ua = nav.userAgent || '';
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
  const isAndroid = /Android/.test(ua);
  const inApp = /KAKAOTALK|NAVER\(inapp|FBAN|FBAV|Instagram|Line\/|DaumApps|KAKAO|InApp|everytime|BandApp/i.test(ua);
  const mm = (q) => { try { return !!(window.matchMedia && window.matchMedia(q).matches); } catch (e) { return false; } };
  const isStandalone = !!(nav.standalone === true || mm('(display-mode: standalone)') || mm('(display-mode: fullscreen)') || mm('(display-mode: minimal-ui)'));
  return { ua, isIOS, isAndroid, inApp, isDesktop: !isIOS && !isAndroid, standalone: isStandalone };
}

function guideKind(v) {
  if (v.isIOS) return v.inApp ? 'ios-inapp' : 'ios';
  if (v.isAndroid) return v.inApp ? 'android-inapp' : 'android';
  return v.inApp ? 'desktop-inapp' : 'desktop';
}

function guideContent(kind) {
  if (kind === 'ios' || kind === 'ios-inapp') {
    return {
      kind,
      title: '📲 아이폰 홈 화면에 추가',
      lead: 'Safari 공유 버튼 → 홈 화면에 추가, 2단계면 끝나요!',
      steps: [
        'Safari 하단(또는 위 주소창)의 공유 버튼 □↑ 을 눌러요.',
        '메뉴를 위로 밀어 “홈 화면에 추가”를 누르고, 오른쪽 위 “추가”를 탭하면 끝!',
      ],
      note: kind === 'ios-inapp'
        ? '지금은 카카오톡 같은 앱 안에서 열린 것 같아요. 오른쪽 아래(또는 위) 메뉴에서 “Safari로 열기”를 먼저 누른 뒤 위 순서대로 해 주세요.'
        : '아이폰은 Safari에서만 추가할 수 있어요. 홈 화면의 호떡 타이쿤 아이콘으로 열면 주소창 없이 전체 화면으로 실행돼요.',
    };
  }
  if (kind === 'android' || kind === 'android-inapp') {
    const inapp = kind === 'android-inapp';
    return {
      kind,
      title: '📲 홈 화면에 앱으로 추가',
      lead: 'Chrome·삼성 인터넷에서 2단계면 끝나요!',
      steps: inapp
        ? [
          '오른쪽 위(또는 아래) 메뉴에서 “다른 브라우저로 열기” → Chrome이나 삼성 인터넷을 눌러요.',
          '“앱 설치” 또는 “홈 화면에 추가”를 누르고 “설치”·“추가”를 누르면 끝! 홈 화면 아이콘으로 주소창 없이 열려요.',
        ]
        : [
          'Chrome·삼성 인터넷에서 오른쪽 위 ⋮(또는 ☰) 메뉴를 눌러요.',
          '“앱 설치” 또는 “홈 화면에 추가”를 누르고 “설치”·“추가”를 누르면 끝! 홈 화면 아이콘으로 주소창 없이 열려요.',
        ],
      note: inapp
        ? '지금은 카카오톡 같은 앱 안 브라우저예요. Chrome·삼성 인터넷에서 열면 버튼 한 번으로 바로 설치할 수 있어요.'
        : '버튼 한 번 설치가 안 뜨면 브라우저 메뉴의 “앱 설치”를 눌러 주세요. 홈 화면의 호떡 타이쿤 아이콘으로 열면 주소창 없이 전체 화면이에요.',
    };
  }
  return {
    kind,
    title: '📲 앱으로 설치',
    lead: '브라우저 메뉴에서 2단계면 끝나요!',
    steps: [
      'Chrome·Edge 주소창 오른쪽의 설치 아이콘(모니터↓) 또는 ⋮ 메뉴의 “앱 설치”를 눌러요.',
      '“설치”를 누르면 주소창 없는 앱 창으로 열리고, 작업 표시줄·홈 화면에서 호떡 타이쿤을 실행할 수 있어요.',
    ],
    note: '설치 아이콘이 안 보이면 Chrome·Edge 최신 버전에서 이 페이지를 열거나, 휴대폰에서는 Chrome·삼성 인터넷(Safari)으로 열어 주세요.',
  };
}

function defaultHint(v) {
  if (v.isIOS) return v.inApp ? '앱 안 브라우저 · Safari로 열어 추가해요' : '아이폰은 공유(□↑) → 홈 화면에 추가';
  if (v.isAndroid) return v.inApp ? '앱 안 브라우저 · Chrome에서 열어 설치해요' : '홈 화면에 추가하면 주소창 없이 열려요';
  return '앱처럼 주소창 없이 전체 화면으로 열려요';
}

export function refresh() {
  if (!E.btnInstall) return;
  const v = env();
  const b = E.btnInstall;
  b.classList.remove('ready', 'isOn');
  b.removeAttribute('aria-disabled');
  let label = '📲 앱으로 설치';
  let hint = '';
  let stateName = 'guide';
  if (v.standalone) {
    label = '✅ 이미 앱으로 실행 중';
    hint = '홈 화면의 호떡 타이쿤 아이콘으로 열려 주소창 없이 실행 중이에요';
    stateName = 'standalone';
    b.classList.add('isOn');
    b.setAttribute('aria-disabled', 'true');
  } else if (installed) {
    label = '✅ 앱으로 설치됨';
    hint = notice || '앱이 설치됐어요! 홈 화면의 호떡 타이쿤 아이콘으로 열어 보세요';
    stateName = 'installed';
    b.classList.add('isOn');
    b.setAttribute('aria-disabled', 'true');
  } else if (deferred) {
    hint = notice || '지금 바로 홈 화면에 추가할 수 있어요!';
    stateName = 'prompt-ready';
    b.classList.add('ready');
  } else {
    hint = notice || defaultHint(v);
  }
  b.textContent = label;
  b.dataset.state = stateName;
  if (E.installHint) E.installHint.textContent = hint;
  // v33: 이미 앱으로 실행 중(standalone)이거나 설치된 상태면 큰 설치 배너를 숨긴다 — 미설치 브라우저에서만 작은 설치 안내 유지
  const bar = E.installBar || (b.closest ? b.closest('.installbar') : null);
  if (bar) bar.hidden = !!(v.standalone || installed);
}

function openGuide(kind) {
  const g = guideContent(kind);
  modalKind = kind;
  if (E.installTitle) E.installTitle.textContent = g.title;
  if (E.installLead) E.installLead.textContent = g.lead;
  if (E.installSteps) E.installSteps.innerHTML = g.steps.map((t, i) => `<li><b class="num">${i + 1}</b><span class="st">${fmtStep(t)}</span></li>`).join('');
  if (E.installNote) { E.installNote.textContent = g.note; E.installNote.hidden = !g.note; }
  if (E.installCard) E.installCard.dataset.kind = kind;
  if (E.pInstall) E.pInstall.hidden = false;
  log('guide-open', { kind });
  try { if (E.btnInstallOk) E.btnInstallOk.focus(); } catch (e) {}
}

export function closeGuide() {
  if (!E.pInstall || E.pInstall.hidden) return;
  E.pInstall.hidden = true;
  log('guide-close', { kind: modalKind });
  modalKind = '';
}

async function promptNative() {
  const d = deferred;
  deferred = null;
  notice = '';
  refresh();
  log('prompt');
  try { d.prompt(); } catch (e) { log('prompt-error', { msg: String((e && e.message) || e) }); }
  try {
    const choice = await d.userChoice;
    lastChoice = (choice && choice.outcome) || '';
    log('choice', { outcome: lastChoice });
    if (lastChoice === 'accepted') {
      installed = true;
      notice = '';
      refresh();
    } else {
      notice = '설치를 취소했어요. 버튼을 다시 누르면 설치할 수 있어요';
      refresh();
    }
  } catch (e) {
    log('choice-error', { msg: String((e && e.message) || e) });
  }
}

function onInstallClick() {
  const v = env();
  if (v.standalone) { log('click-noop', { kind: 'standalone' }); return; }
  if (installed) { log('click-noop', { kind: 'installed' }); return; }
  try { hooks.sfxUi && hooks.sfxUi(); } catch (e) {}
  if (deferred) { promptNative(); return; }
  notice = '';
  refresh();
  openGuide(guideKind(v));
}

export function initPwaUi(refs, opts) {
  E = refs || {};
  hooks = Object.assign({ sfxUi: () => {} }, opts || {});
  if (bound) { refresh(); return; }
  bound = true;
  if (E.btnInstall) E.btnInstall.addEventListener('click', onInstallClick);
  if (E.btnInstallOk) E.btnInstallOk.addEventListener('click', () => { try { hooks.sfxUi && hooks.sfxUi(); } catch (e) {} closeGuide(); });
  if (E.btnInstallClose) E.btnInstallClose.addEventListener('click', () => { try { hooks.sfxUi && hooks.sfxUi(); } catch (e) {} closeGuide(); });
  if (E.pInstall) E.pInstall.addEventListener('click', (e) => { if (e.target === E.pInstall) closeGuide(); });
  try {
    window.addEventListener('beforeinstallprompt', (e) => {
      try { e.preventDefault(); } catch (err) {}
      deferred = e;
      notice = '';
      log('beforeinstallprompt');
      refresh();
    });
    window.addEventListener('appinstalled', () => {
      deferred = null;
      installed = true;
      notice = '';
      log('appinstalled');
      refresh();
    });
  } catch (e) {}
  refresh();
}

// =====================================================================
// v15: 친구에게 공유하기 (#btnShare · #shareHint) — Web Share API → 클립보드 폴백
//   · navigator.share 가 있으면 { title, text, url } 로 네이티브 공유 시트 호출(AbortError 는 조용히 무시).
//   · 없거나 실패하면 navigator.clipboard.writeText → execCommand('copy') 폴백으로 URL 복사.
//   · 복사 성공 시 안내 문구: "링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요"
// =====================================================================
export const SHARE = {
  title: '🥞 달콤 바삭 호떡 타이쿤',
  text: '직접 반죽 누르고 호떡 굽는 3D 호떡 장사 게임! 같이 해 보자 🍯',
  url: 'https://hotteok-tycoon-iota.vercel.app',
};
const SHARE_HINT = '카톡·문자로 보내 같이 해요';
const COPY_DONE = '링크 복사 완료! 카톡이나 문자에 붙여넣어 보세요';
let SE = {};                       // { btnShare, shareHint }
let shareBound = false;
let shareLast = { mode: '', url: '', hint: SHARE_HINT, error: '' };
const shareLogs = [];

function shareLog(type, extra) {
  try {
    shareLogs.push(Object.assign({ type, t: Math.round((typeof performance !== 'undefined' ? performance.now() : 0)) }, extra || {}));
    if (shareLogs.length > 60) shareLogs.shift();
  } catch (e) {}
}

function setShareHint(msg, done) {
  if (SE.shareHint) { SE.shareHint.textContent = msg; SE.shareHint.classList.toggle('done', !!done); }
  if (SE.btnShare) SE.btnShare.classList.toggle('done', !!done);
  shareLast.hint = msg;
}

function copyExecFallback(url) {
  try {
    const ta = document.createElement('textarea');
    ta.value = url; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta);
    ta.select(); try { ta.setSelectionRange(0, url.length); } catch (e) {}
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return !!ok;
  } catch (e) { return false; }
}

async function copyShareUrl(url) {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(url);
      return 'clipboard';
    }
  } catch (e) {}
  return copyExecFallback(url) ? 'execCommand' : 'failed';
}

export async function shareGame() {
  const url = SHARE.url;
  const nav = (typeof navigator !== 'undefined' && navigator) || {};
  if (typeof nav.share === 'function') {
    try {
      await nav.share({ title: SHARE.title, text: SHARE.text, url });
      shareLog('share-ok', { url });
      shareLast = { mode: 'share', url, hint: '공유 창을 열었어요! 친구를 골라 보내 보세요', error: '' };
      setShareHint(shareLast.hint, true);
      if (hooks.toast) { try { hooks.toast('공유 창을 열었어요! 친구를 골라 보내 보세요', 'ok'); } catch (e) {} }
      return shareLast;
    } catch (e) {
      const name = (e && e.name) || '';
      if (name === 'AbortError') { shareLog('share-abort', { name }); return shareLast; }   // 사용자가 공유 창을 닫음 — 조용히 무시
      shareLog('share-fail', { name, msg: String((e && e.message) || e) });
      // 그 외 실패는 아래 클립보드 폴백으로 이어서 링크를 복사해 준다
    }
  }
  const via = await copyShareUrl(url);
  if (via === 'failed') {
    shareLog('copy-failed', { url });
    shareLast = { mode: 'failed', url, hint: '링크 복사에 실패했어요. 주소창의 주소를 복사해 보내 주세요', error: 'copy-failed' };
    setShareHint(shareLast.hint, false);
    return shareLast;
  }
  shareLog(via === 'clipboard' ? 'copy-clipboard' : 'copy-exec', { url });
  shareLast = { mode: 'copy', url, hint: COPY_DONE, error: '' };
  setShareHint(COPY_DONE, true);
  if (hooks.toast) { try { hooks.toast(COPY_DONE, 'ok'); } catch (e) {} }
  return shareLast;
}

function onShareClick() {
  try { hooks.sfxUi && hooks.sfxUi(); } catch (e) {}
  shareLog('click');
  return shareGame();
}

export function initShareUi(refs, opts) {
  SE = refs || {};
  if (opts) hooks = Object.assign({}, hooks, opts);
  if (shareBound) return;
  shareBound = true;
  if (SE.btnShare) SE.btnShare.addEventListener('click', onShareClick);
  setShareHint(SHARE_HINT, false);
}

export function shareState() {
  const nav = (typeof navigator !== 'undefined' && navigator) || {};
  return {
    buttonText: SE.btnShare ? SE.btnShare.textContent : '',
    buttonVisible: !!(SE.btnShare && SE.btnShare.offsetParent),
    hint: SE.shareHint ? SE.shareHint.textContent : '',
    hasShare: typeof nav.share === 'function',
    last: Object.assign({}, shareLast),
    log: shareLogs.slice(-24),
    data: Object.assign({}, SHARE),
  };
}

export function state() {
  const v = env();
  return {
    isIOS: v.isIOS, isAndroid: v.isAndroid, isDesktop: v.isDesktop, inApp: v.inApp,
    standalone: v.standalone, installed, hasPrompt: !!deferred, lastChoice,
    modalOpen: !!(E.pInstall && !E.pInstall.hidden), modalKind,
    title: E.installTitle ? E.installTitle.textContent : '',
    lead: E.installLead ? E.installLead.textContent : '',
    steps: E.installSteps ? Array.from(E.installSteps.querySelectorAll('li .st')).map((x) => x.textContent) : [],
    note: E.installNote ? E.installNote.textContent : '',
    buttonText: E.btnInstall ? E.btnInstall.textContent : '',
    buttonState: E.btnInstall ? (E.btnInstall.dataset.state || '') : '',
    buttonVisible: !!(E.btnInstall && E.btnInstall.offsetParent),
    hint: E.installHint ? E.installHint.textContent : '',
    log: (Array.isArray(S.pwaLog) ? S.pwaLog : []).slice(-24),
    ua: v.ua,
  };
}
