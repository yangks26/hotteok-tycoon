// 달콤 바삭 호떡 타이쿤 — 진입점: UI 초기화 + rAF 루프 + 테스트 훅(window.__ht)
import { clockPaused } from './clock.js';
import { BUILD, TARGET, ING, TRAY_CAP } from './config.js';
import * as CFG from './config.js';
import { S } from './state.js';
import * as engine from './game/engine.js';
import * as uiMod from './ui/ui.js';
import * as Tut from './ui/tutorial.js';
import * as render from './ui/render.js';
import { charStatus } from './ui/world3d.js';
import { FX } from './ui/fx.js';
import { OverFX } from './ui/overfx.js';
import * as RoomNet from './net/room.js';
import * as LobbyNet from './net/lobby.js';
import * as SFX from './audio/sfx.js';
import * as BGM from './audio/bgm.js';
import * as Haptics from './ui/haptics.js';
import * as Orient from './ui/orient.js';

const BUILD_VERSION = BUILD;

window.__ht = {
  build: BUILD_VERSION,
  S, engine, ui: uiMod, render, FX, overfx: OverFX, room: RoomNet, lobby: LobbyNet, sfx: SFX, bgm: BGM,
  TARGET, ING, TRAY_CAP, CFG,
  get net() { return S.net; },
  get fireLog() { return S.fireLog; },
  get pestLog() { return S.pestLog; },
  get gustLog() { return S.gustLog; },
  get greetLog() { return S.greetLog; },
  get sampleLog() { return S.sampleLog; },
  get flipLog() { return render.G.flipLog; },
  get pressGauge() { return render.G.pressGauge || null; },
  get discardLog() { return S.discardLog || []; },
  get upgradeLog() { return S.upgradeLog || []; },
  get sfxLog() { return S.sfxLog; },
  get pwaLog() { return S.pwaLog || []; },
  get pwa() { return uiMod.pwaState(); },
  get share() { return uiMod.shareState(); },
  get attackLog() { return S.attackLog; },
  get toastLog() { return S.toastLog; },
  get craftLog() { return S.craftLog; },
  get pressLog() { return S.pressLog; },
  get serveFxLog() { return S.serveFxLog; },
  get dragLog() { return S.dragLog; },
  get plateTapLog() { return S.plateTapLog || []; },
  get tasteBadges() { return render.G.tasteBadges || []; },
  get dragGhost() { return render.G.dragGhost || null; },
  get tut() { return S.tut; },
  get hapticLog() { return S.hapticLog || []; },
  get ori() { return Orient.oriState(); },
  get goldenLog() { return S.goldenLog || []; },
  get missionLog() { return S.missionLog || []; },
  get toppingLog() { return S.toppingLog || []; },
  get vipLog() { return S.vipLog || []; },
  get tubDragLog() { return S.tubDragLog || []; },
  // v25: 도마 빚기 · ✨ 속 듬뿍 · 종이컵 포장 기록
  get boardLog() { return S.boardLog || []; },
  get extraFillLog() { return S.extraFillLog || []; },
  get packLog() { return S.packLog || []; },
  get packFx() { return render.G.packFx || null; },
  get boardShape() { return render.G.boardShape || null; },
  // v29: 후반 업그레이드 기록
  get doubleLog() { return S.doubleLog || []; },
  // v30/v31: 🧂 시나몬 기록
  get cinna() { return S.cinna || null; },
  get cinnaLog() { return S.cinnaLog || []; },
  get cinna3d() { return render.G.cinna3d || null; },
  get cinnaUi() { return render.G.cinnaUi || null; },
  get cinnaDrag() { return render.G.cinnaDrag || null; },
  get cinnaGhost() { return render.G.cinnaGhost || null; },
  // v32: 🍯 꿀+ 즉시 토핑 기록
  get honey() { return S.honey || null; },
  get honeyLog() { return S.honeyLog || []; },
  get honeyFx() { return render.G.honeyFx || null; },
  get honeyUi() { return render.G.honeyUi || null; },
  get honeyDrag() { return render.G.honeyDrag || null; },
  get honeyGhost() { return render.G.honeyGhost || null; },
  get standLog() { return S.standLog || []; },
  get autoOilLog() { return S.autoOilLog || []; },
  get managerLog() { return S.managerLog || []; },
  get truckUpg() { return render.truckUpgInfo ? render.truckUpgInfo() : null; },
  get hearts() { return render.G.hearts || []; },
  haptics: () => Haptics.hapticStatus(),
  missions: () => engine.missionState(),
  tutorial: { state: () => uiMod.tutorialState(), start: () => uiMod.startTutorialManual(), skip: () => uiMod.skipTutorial(), goReal: () => Tut.goReal(), backToLobby: () => Tut.backToLobby(),
    steps: Tut.TUT_STEPS, flag: () => Tut.tutFlag(), shouldAutoRun: () => Tut.shouldAutoRun(), isE2EQuery: () => Tut.isE2EQuery(), mark: (v) => Tut.markTut(v), setSkip: (v) => Tut.setSkipTut(v) },
  debug: {
    itemXY(id) { return render.itemCenter(id); },
    platePoint(nx, ny) { return render.normCenter(nx, ny); },
    plateCenter() { return render.plateCenter(); },
    benchXY(key) { return render.benchCenter(key); },
    tapTub(id) { return engine.tapTub(id); },
    requestCraft(ing, target) { return engine.debugRequestCraft(ing, target === undefined ? null : target); },
    finishCraft() { return engine.debugFinishCraft(); },
    pressDown(id) { return engine.debugPressDown(id); },
    pressUp(id) { return engine.debugPressUp(id); },
    finishPress(id) { return engine.debugFinishPress(id); },
    setOil(v) { return engine.debugSetOil(v); },
    setPressOil(v) { return engine.debugSetPressOil(v); },
    pourOil() { return engine.debugPourOil(); },
    setDough(v) { return engine.debugSetDough(v); },
    setCook(id, v) { return engine.debugSetCook(id, v); },
    addTension(v) { return engine.debugAddTension(v); },
    award(n) { return engine.debugAward(n); },
    setMoney(n) { return engine.debugSetMoney(n); },
    attack(kind, from) { return engine.receiveAttack(kind, from || '테스트 상대'); },
    attackOpp(kind) { return engine.debugAttackOnOpp(kind); },
    fever() { engine.debugFever(); },
    skipCountdown() { return engine.skipCountdown(); },
    serve(ci) { return engine.debugServe(ci); },
    setCustomer(slot, type, ing, need, pref, special) { return engine.debugSetCustomer(slot, type, ing, need, pref, special); },
    // v25: 도마 직접 빚기 3단계 · ✨ 속 듬뿍
    tapBoard(opts) { return engine.tapBoard(opts); },
    extraFill(via) { return engine.extraFill(via); },
    // v34: 속재료 그릇 떠 넣기 · 도마 반죽 버리기 · 스쿱/손님 초기 등장 템포 훅
    tapBowl(via) { return engine.debugTapBowl(via); },
    discardBoard(via) { return engine.debugDiscardBoard(via); },
    scoopState() { return engine.debugScoopState(); },
    fillInitialCustomers() { return engine.debugFillInitialCustomers(); },
    spawnTempo() { return engine.debugSpawnTempo(); },
    // v36: 골목 행인(걷기·힐끗·관심→방문) · 재입장 템포 · 손님 퇴장 연출 훅
    walkers() { return render.walkerDebug(); },
    walkerGlance(i, ms) { return render.walkerGlance(i, ms); },
    walkerVisit(slot, dwellMs) { return render.walkerVisit(slot, dwellMs); },
    cancelWalkIn(slot, why) { try { S.custPending[slot] = 0; } catch (e) {} return render.cancelWalkIn(slot, why || 'debug'); },
    departure() { return render.departureDebug(); },
    reentryPlan() { return engine.reentryPlan(); },
    spawnDelaySample() { return engine.debugSpawnDelay(); },
    arriveCustomer(slot, via) { return engine.arriveCustomer(slot, via || 'debug'); },
    boardState() { return engine.debugBoardState(); },
    placeShaped(ing, nx, ny, extra) { return engine.debugPlaceShaped(ing, nx, ny, extra); },
    packInfo() { return { fx: render.G.packFx || null, count: render.G.packCount || 0, log: (S.packLog || []).slice(-6) }; },
    tapTraySlot(slot) { return engine.debugTapTraySlot(slot); },
    toggleTopping(id) { return engine.debugToggleTopping(id); },
    // v31: 🧂 시나몬 상시 병 도구
    cinnaTap(via) { return engine.debugCinnaTap(via); },
    cinnaDrop(target) { return engine.debugCinnaDrop(target); },
    cinnaState() { return engine.debugCinnaState(); },
    cinnaHit(x, y) { return render.cinnaHit(x, y); },
    // v32: 🍯 꿀+ 즉시 토핑 · 쟁반→손님 드래그 서빙
    honeyTap(via) { return engine.debugHoneyTap(via); },
    honeyDrop(target) { return engine.debugHoneyDrop(target); },
    honeyState() { return engine.debugHoneyState(); },
    serveTraySlotTo(ci, slot) { return engine.debugServeTraySlotTo(ci, slot); },
    setSimRep(v) { S.sim.rep = Math.max(0, Math.round(Number(v) || 0)); return S.sim.rep; },
    setUpg(obj) {
      const o = obj || {};
      const U = { plate: false, press: false, oil: false, tray: false, sweet: false, choco: false, icecream: false, stove: false, neon: false, stand: false, double: false, autooil: false };
      for (let i = 0; i < CFG.UPGRADE_ORDER.length; i++) {
        const k = CFG.UPGRADE_ORDER[i]; if (k === 'staff') continue;
        if (k === 'plate' || k === 'press' || k === 'tray') { const lv = CFG.upgLv(o, k); U[k] = lv > 0 ? lv : false; }
        else U[k] = !!o[k];
      }
      S.sim.upg = U;
      if (S.mode === 'sim') {
        S.upg = Object.assign({}, U);
        engine.debugApplyUpgrades();
        S.patienceMul = U.stove ? CFG.STOVE_PATIENCE_MUL : 1;
        S.tipMul = U.neon ? CFG.NEON_TIP_MUL : 1;
      }
      return S.upg;
    },
    // v29: 후반 업그레이드 · 6종 메뉴 · 2호점
    upgState() { return engine.debugUpgState(); },
    setStaff(v) { return engine.debugSetStaff(v); },
    setBank(n) { return engine.debugSetBank(n); },
    standNext(ms) { return engine.debugStandNext(ms); },
    franchise() { return engine.debugFranchise(); },
    truckUpg() { return render.truckUpgInfo(); },
    menuBoard() { return render.menuBoardInfo ? render.menuBoardInfo() : null; },
    feverFx() { return render.G.feverFx; },
    decorInfo() { return { g: render.G.decor, banner: render.G.decorBanner, hudSlots: render.G.hudSlots, hearts: render.G.hearts || [] }; },
    hudLayout() { return render.hudLayoutInfo(); },
    clearHoles() { return engine.debugClearItems(); },
    clearItems() { return engine.debugClearItems(); },
    place(ing, nx, ny) { return engine.debugPlace(ing, nx, ny); },
    setPos(id, nx, ny) { return engine.debugSetPos(id, nx, ny); },
    dragTo(id, nx, ny) { return engine.debugDragTo(id, nx, ny); },
    dragStart(id) { return engine.dragStart(id); },
    dragMove(id, nx, ny) { return engine.dragMove(id, nx, ny); },
    dragEnd(id) { return engine.dragEnd(id); },
    tapItem(id) { return engine.debugTapItem(id); },
    tapPlate(nx, ny) { return engine.debugTapPlate(nx, ny); },
    items() { return S.items.map((it) => ({ id: it.id, ing: it.ing, stage: it.stage, x: +it.x.toFixed(3), y: +it.y.toFixed(3), cook: +it.cook.toFixed(2), round: it.round, zone: it.zone, heat: it.heat })); },
    itemInfo(id) { const it = engine.itemById(id); if (!it) return null; const px = render.itemPx(it); return { id: it.id, x: it.x, y: it.y, px: px.x, py: px.y, r: px.r, visualR: render.visualRadiusOf(it), visualThick: render.thicknessPxOf(it), stage: it.stage, round: it.round, cook: it.cook, zone: it.zone, heat: it.heat, dragging: it.dragging, pressing: it.pressing, pressQ: it.pressQ, extra: !!it.extra, shaped: !!it.shaped }; },
    resize() { render.resize('debug'); },
    resizeLog() { return { count: render.G.resizeCount || 0, log: (render.G.resizeLog || []).slice(-14) }; },
    viewMetrics() { return render.viewMetrics(); },
    doughTex() { return render.doughTexInfo(); },
    plateTapState() { return uiMod.plateTapState(); },
    tut() { return uiMod.tutorialState(); },
    missions() { return engine.missionState(); },
    hapticStatus() { return Haptics.hapticStatus(); },
    goldenLog() { return (S.goldenLog || []).slice(); },
    screen() { return { screen: S.screen, phase: S.phase, running: S.running, money: S.money, items: S.items.length }; },
    // ===== 6차: 2.5D 골목 트럭 시뮬레이터 훅 =====
    setNet(n) { return engine.debugSetNet(n); },
    ledger() { return engine.debugLedger(); },
    igniteFire(nx, ny, cause) { return engine.debugIgniteFire(nx, ny, cause); },
    setOilLowMs(v) { return engine.debugSetOilLowMs(v); },
    extDown(x, y) { return engine.debugExtDown(x, y); },
    extMove(x, y) { return engine.debugExtMove(x, y); },
    extUp() { return engine.debugExtUp(); },
    fireInfo() { return engine.debugFireInfo(); },
    spawnPest(kind) { return engine.debugSpawnPest(kind); },
    pestUntil(ms) { return engine.debugPestUntil(ms); },
    spawnGust() { return engine.debugSpawnGust(); },
    gustUntil(ms) { return engine.debugGustUntil(ms); },
    greet(ci) { return engine.debugGreet(ci); },
    greetAll() { return engine.debugGreetAll(); },
    giveSample() { return engine.debugGiveSample(); },
    setSample(v) { return engine.debugSetSample(v); },
    endDay(r) { return engine.debugEndDay(r); },
    buyUpgrade(id) { return engine.debugBuyUpgrade(id); },
    addBank(n) { return engine.debugAddBank(n); },
    setDayRemaining(ms) { return engine.debugSetDayRemaining(ms); },
    simReset() { return engine.debugSimReset(); },
    trashXY() { return render.trashCenter(); },
    trashInfo() { return render.trashInfo(); },
    trayXY() { return render.trayCenter(); },
    tapTray() { return engine.debugTapTray(); },
    // v11: 알바생 · 손님 앞 쟁반(맛 배지 스트립 · 3D 미니 · 호버) 테스트 훅
    staffInfo() { return engine.debugStaffInfo(); },
    staffReady() { return engine.debugStaffReady(); },
    staffSpeed(mul) { return engine.debugStaffSpeed(mul); },
    staff() { return Object.assign({}, render.G.staff, { badge: render.G.staff ? render.G.staff.badge : null }); },
    staffXY() { return render.staffClientXY(); },
    trayStrip() { return render.G.trayStrip; },
    trayInfo() {
      const G = render.G, W = G.three && G.three.world;
      const minis = W && W.trayMini ? W.trayMini.map((m, i) => ({ i, visible: !!m.visible, ing: m.visible && S.tray[i] ? S.tray[i].ing : null, crispy: m.visible && S.tray[i] ? !!S.tray[i].crispy : false, golden: m.visible && S.tray[i] ? !!S.tray[i].perfect : false, cinna: m.visible ? !!(m.userData.cinna && m.userData.cinna.visible) : false, honeyPlus: m.visible ? !!(m.userData.honeyPlus && m.userData.honeyPlus.visible) : false, halo: !!(m.userData.halo && m.userData.halo.visible), emissive: m.userData.mat.emissive ? m.userData.mat.emissive.getHexString() : '', emissiveI: m.userData.mat.emissiveIntensity != null ? +m.userData.mat.emissiveIntensity.toFixed(2) : 0, scale: +m.scale.x.toFixed(3), tops: m.visible ? Object.keys(m.userData.tops).filter((k) => m.userData.tops[k].visible) : [], flame: m.visible ? !!m.userData.flame.visible : false, color: m.userData.mat.color.getHexString() })) : [];
      return { tray3d: G.tray3d, benchTray: G.bench && G.bench.tray, strip: G.trayStrip, hover: G.hover, minis, trayProp: !!(W && W.trayProp), trayShadow: !!(W && W.trayShadow), staffVisible: !!(W && W.staff && W.staff.visible) };
    },
    hoverBench(key) { const G = render.G; G.hover = { bench: key || null, tray: key === 'tray' }; return G.hover; },
    simEventOfDay(day) { return engine.debugSimEventOfDay(day); },
    menuWeights() { return engine.debugMenuWeights(); },
    hitItemDetail(cssX, cssY) { return render.hitItemDetail(cssX, cssY); },
    benchXY2(k) { return render.benchCenter(k); },
    alley() { return render.G.alley ? { W: render.G.alley.W, H: render.G.alley.H, log: render.G.alley.log } : null; },
    itemRing(id) { const r = render.G.itemRings ? render.G.itemRings.get(id) : null; return r ? { x: +r.x.toFixed(1), y: +r.y.toFixed(1), rx: +r.rx.toFixed(1), ry: +r.ry.toFixed(1), kind: r.kind } : null; },
    pestXY() { return render.pestClientXY(); },
    item3D(id) { return render.item3D(id); },
    // v19: 트럭 실내 소품·스테인리스·조명·뒤집개/기름붓기/김 스파크 검증 훅
    interior() { return render.interiorMetrics(); },
    domBox(id) { return render.domBoxDebug(id); },
    spatulaHold(frac) { return render.setSpatulaHold(frac); },
    oilPourHold(k) { return render.setOilPourHold(k); },
    // ===== v13: 3D 리얼 휴머노이드(GLB) 캐릭터 훅 =====
    characters() { return charStatus(); },
    custModel() {
      const T = render.G.three; const W = T.world; if (!T.ready || !W) return [];
      return W.custGroups.map((holder, i) => {
        // 현재 손님(custId)의 그룹만 — 퇴장 중인 이전 손님 그룹은 제외
        const curC = S.customers[i];
        const cands = holder.children.filter((ch) => ch.userData && ch.userData.parts && (ch.userData.kind === 'glb' || ch.userData.kind === 'proc'));
        const g = (curC && cands.find((ch) => ch.userData.custId === curC.id)) || cands[cands.length - 1] || holder.children[0];
        const ud = g && g.userData; if (!ud || !ud.parts) return null;
        return { slot: i, kind: ud.kind, type: ud.type || null, key: ud.key || null, scale: ud.scale || 0,
          clip: ud.clip || '', mixT: ud.mixer ? +ud.mixer.time.toFixed(2) : 0,
          idleT: ud.actions && ud.actions.Idle ? +ud.actions.Idle.time.toFixed(3) : 0,
          idleTS: ud.actions && ud.actions.Idle ? +ud.actions.Idle.timeScale.toFixed(2) : 0,
          skinned: ud.skinned ? ud.skinned.length : 0, bones: ud.bones && ud.bones.raw ? Object.keys(ud.bones.raw).length : 0,
          materials: ud.materials || null, hat: !!ud.parts.hat, hatType: ud.shape ? ud.shape.hatType : '', scarf: !!ud.parts.scarf,
          glasses: !!ud.parts.glasses, bag: !!ud.parts.bag, megaphone: !!ud.parts.megaphone, cup: !!(ud.parts.cup && ud.parts.cup.visible),
          kid: !!ud.kidData, kidClip: ud.kidData ? (ud.kidData.clip || '') : '', kidMixT: ud.kidData ? +ud.kidData.mixer.time.toFixed(2) : 0,
          shadow: !!ud.parts.shadow, visible: holder.visible,
          hatBone: ud.parts.hat && ud.parts.hat.parent ? ud.parts.hat.parent.name : '', scarfBone: ud.parts.scarf && ud.parts.scarf.parent ? ud.parts.scarf.parent.name : '',
          cupBone: ud.parts.cup && ud.parts.cup.parent ? ud.parts.cup.parent.name : '' };
      });
    },
    staffModel() {
      const T = render.G.three; const W = T.world; if (!T.ready || !W || !W.staff) return null;
      const st = W.staff; const parts = st.userData.parts || {}; const content = st.userData.content; const ud = content && content.userData ? content.userData : {};
      return { kind: st.userData.kind || '', visible: !!st.visible, scale: ud.scale || 0, clip: ud.clip || '', mixT: ud.mixer ? +ud.mixer.time.toFixed(2) : 0,
        skinned: ud.skinned ? ud.skinned.length : 0, bones: ud.bones && ud.bones.raw ? Object.keys(ud.bones.raw).length : 0, materials: ud.materials || null,
        apron: !!parts.apron, apronBone: parts.apron && parts.apron.parent ? parts.apron.parent.name : '',
        hat: !!parts.hat, hatKids: parts.hat ? parts.hat.children.length : 0, hatBone: parts.hat && parts.hat.parent ? parts.hat.parent.name : '',
        cup: !!(parts.cup && parts.cup.visible), cupBone: parts.cup && parts.cup.parent ? parts.cup.parent.name : '',
        lv2: !!(parts.lv2 && parts.lv2.visible), lv2Hat: !!(parts.lv2Hat && parts.lv2Hat.visible), lv3: !!(parts.lv3 && parts.lv3.visible), shadow: !!parts.shadow,
        position: [+st.position.x.toFixed(3), +st.position.y.toFixed(3), +st.position.z.toFixed(3)] };
    },
    // ===== v7: 1인칭 3D (Three.js) 훅 =====
    three() {
      const T = render.G.three;
      if (!T.ready) return { ready: false, error: T.error, lost: T.lost };
      const gl = T.renderer.getContext();
      return {
        ready: true, engine: 'three.js', three: T.rev, webgl: !!gl, webgl2: !!T.renderer.capabilities.isWebGL2,
        lost: T.lost, restored: T.restored, frames: T.frames, calls: T.calls, triangles: T.triangles,
        geometries: T.geometries, textures: T.textures, pixelRatio: T.renderer.getPixelRatio(),
        size: [T.renderer.domElement.width, T.renderer.domElement.height], fov: T.camera.fov,
        cameraPos: [+T.camera.position.x.toFixed(3), +T.camera.position.y.toFixed(3), +T.camera.position.z.toFixed(3)],
        world: { customers: T.world.custGroups.map((g) => g.visible), rival: T.world.rival.visible, rivalQueue3D: T.world.rivalQueue.filter((q) => q.visible).length, cat: false, dove: false,
          fire: T.world.fireGroup.visible, ext: T.world.extinguisher.rotation.z, awningFlap: +(T.world.awning ? T.world.awning.geometry.attributes.position.array[2] : 0).toFixed(4),
          awningAmp: +(render.G.awningAmp || 0).toFixed(4), bulbs: T.world.bulbs.length, awning: !!T.world.awning,
          snow: T.world.snow.userData.N, flames: T.world.flames.length, trayMinis: render.G.trayMinis, steam3d: render.G.steam3d, shadows: render.G.shadows,
          rivalLink: render.G.rivalLink, custAnim: render.G.custAnim, doughAnim: render.G.doughAnim, oilSparks: render.G.oilSparks, servedBlows: render.G.servedBlows,
          staff: !!(T.world.staff && T.world.staff.visible), staffLevel: render.G.staff ? render.G.staff.level : 0, staffPose: render.G.staff ? render.G.staff.pose : '',
          staffKind: (T.world.staff && T.world.staff.userData) ? T.world.staff.userData.kind : '',
          custKinds: T.world.custGroups.map((grp) => { const ch = grp.children.find((x) => x.userData && x.userData.parts); return ch ? ch.userData.kind : ''; }),
          charReady: !!(T.world.char && T.world.char.ready), charError: T.world.char ? T.world.char.error : null,
          tray3d: render.G.tray3d, trayProp: !!(T.world.trayProp && T.world.trayProp.visible) },
      };
    },
    sampleGL(pts) { return render.sampleGL(pts); },
    hitTest(cssX, cssY) { return { plate: render.hitPlate(cssX, cssY), item: render.hitItem(cssX, cssY), bench: render.hitBench(cssX, cssY), trash: render.hitTrash(cssX, cssY), norm: render.pxToNorm(cssX, cssY) }; },
    hitPest(clientX, clientY) { return render.hitPest(clientX, clientY); },
    hitCustomer(clientX, clientY) { return render.hitCustomer(clientX, clientY); },
    world() { return { contentWorld: { w: render.G.contentWorld.w, h: render.G.contentWorld.h }, itemRWorld: render.G.itemRWorld, zoneWorld: render.G.zoneWorld, screen: { W: render.G.W, H: render.G.H, itemR: render.G.itemR, zoneR: render.G.zoneR } }; },
  },
};

uiMod.initUI();
// v23: 화면 방향 모드는 initUI 안의 Orient.initOrientation 이 저장값대로 복원한다(자동이면 unlock · 세로/가로 고정이면 lock 시도 · 실패는 조용히 무시).
if (S.cfg.bgm) { try { BGM.startBgm(); } catch (e) {} }

let last = performance.now();
function frame() {
  const now = performance.now();   // 일시정지 구간이 빠진 게임 시간
  const dt = Math.max(0, Math.min(120, now - last));
  last = now;
  try {
    if (!clockPaused()) engine.update(dt, now);
    FX.update(dt);
    OverFX.update(now);
    if (S.screen === 'game') {
      render.draw(now, dt);          // v7: 통합 1인칭 3D WebGL 씬 + 2D 오버레이(링·배지·압력 게이지)
      uiMod.updateHud(now);
      uiMod.updateTutorial(now);     // v17: 인터랙티브 튜토리얼 — 단계 판정·하이라이트 링·화살표·말풍선
    }
    FX.render();                     // v7: 3D 위 클라이언트 좌표 2D 파티클(김·연기·분말·텍스트)
    OverFX.draw(now);
  } catch (e) {
    console.error('[frame]', e);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 첫 사용자 제스처에서 오디오 컨텍스트 깨우기
window.addEventListener('pointerdown', () => SFX.ensureAudio(), { once: true, capture: true });
window.addEventListener('keydown', () => SFX.ensureAudio(), { once: true, capture: true });

// PWA 서비스워커 등록 (설치형 앱 · 오프라인 셸)
// v23: 새 서비스워커가 제어를 넘겨받으면(배포 직후 새 빌드) 한 번만 새로고침해 HTML·JS/CSS 가 같은 빌드로 맞춰지게 한다.
if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  let swReloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || swReloading) return;
    try { if (sessionStorage.getItem('ht-sw-reloaded') === '1') return; sessionStorage.setItem('ht-sw-reloaded', '1'); } catch (e) {}
    swReloading = true;
    try { location.reload(); } catch (e) {}
  });
  window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
}
