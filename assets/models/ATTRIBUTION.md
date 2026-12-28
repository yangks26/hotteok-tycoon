# 3D 휴머노이드 모델 출처 · 라이선스 (v13)

호떡 타이쿤의 손님·알바생 3D 캐릭터는 **Quaternius 「Ultimate Animated Character Pack」** (2019-11, CC0 1.0 Universal · 퍼블릭 도메인 · 상업적 사용/수정 자유 · 출처 표기 불필요)의
캐릭터 GLB 를 로컬 번들한 것입니다. 원본 팩은 FBX/OBJ/Blend 이며, 아래 배포 사본은 동일 팩을 glTF(meshopt 압축 + KHR_mesh_quantization, 미터·Y-up·바닥 원점 정규화) 로 변환한 것입니다.

| 파일 | 크기 | 원본 캐릭터 | 출처 URL |
| --- | --- | --- | --- |
| `chef_male.glb` | 340,704 B | chef-male (셰프 복 · 빨간 넥타이) | https://huggingface.co/datasets/XXIautomate/realm-cc0-library/resolve/main/animated-characters/chef-male.glb |
| `suit_male.glb` | 353,416 B | suit-male (정장 재킷 · 넥타이 · 바지) | https://huggingface.co/datasets/XXIautomate/realm-cc0-library/resolve/main/animated-characters/suit-male.glb |
| `suit_female.glb` | 356,204 B | suit-female | https://huggingface.co/datasets/XXIautomate/realm-cc0-library/resolve/main/animated-characters/suit-female.glb |

- 라이선스 원문: https://quaternius.com/packs/ultimatedanimatedcharacter.html (CC0), 팩 라이선스 표기: https://opengameart.org/content/animated-characters-pack
- 다운로드일: 2026-12-26 · SHA-256: `chef_male.glb` c926f3de…c99c09 · `suit_male.glb` 1cc2f886…6c410 · `suit_female.glb` fc8ae57f…b78c8
- 변환(원본 작성자가 아님): XXIautomate/realm-cc0-library 데이터셋의 "정규화(meters, Y-up, on the ground)·meshopt/WebP 압축" 사본. 이미지 텍스처 없음(머티리얼 컬러만 사용).
  - 주의: 변환 사본의 `baseColorFactor` 는 알파가 0 으로 비어 있어 그대로는 투명하게 그려진다 → `world3d.js` 에서 머티리얼을 복제해 `alphaTest=0, opacity=1`, 색은 파트별 팔레트로 덮어써 사용한다.

## 직접 검사한 구조 (2026-12-26, GLTFLoader r160 + MeshoptDecoder)

| 모델 | 삼각형 | 스킨 관절 | 클립 (11) | Idle 자세 키 | 원점 | 머티리얼 |
| --- | --- | --- | --- | --- | --- | --- |
| chef_male | 5,452 | 32 | Defeat, **Idle**, **PickUp**, Punch, RecieveHit, Shoot_OneHanded, SitDown, StandUp, **Victory**, **Walk**, **Walk_Carry** | 1.773 m | 발바닥 y=0 · 정면 +Z | Skin, Clothes, Band, DarkClothes, Face, Hair |
| suit_male | 6,518 | 32 | 동일 11 클립 | 1.843 m | 발바닥 y=0 · 정면 +Z | Skin, Black(재킷+바지), Belt, Shirt(속셔츠), Details(넥타이), Face, Hair |
| suit_female | 6,518 | 32 | 동일 11 클립 | 1.756 m | 발바닥 y=0 · 정면 +Z | 동일 |

- 공통 본(32): `Head, Neck, Torso, Abdomen, Hips, ShoulderL/R, UpperArmL/R, LowerArmL/R, FistL/R, UpperLegL/R, LowerLegL/R, FootL/R, …` (glTF 원본의 `Fist.L` 은 three.js 이름 정리로 `FistL`).
- 클립 이름 접두사 `CharacterArmature|CharacterArmature|` 는 로드 시 `|` 뒤만 남겨 `Idle`·`Walk`·`PickUp`·`Victory`·`Walk_Carry` 로 쓴다.
- `suit_*` 의 `Black` 머티리얼은 재킷과 바지를 함께 덮으므로, 로드 시 지오메트리 그룹을 허리(Belt) 높이로 나눠 위=`외투`, 아래=`바지` 색을 따로 입힌다(바인드 포즈 경계: male −0.3175 · female −0.2885).

## 벤더 라이브러리 (MIT)

- `vendor/GLTFLoader.js`, `vendor/BufferGeometryUtils.js`, `vendor/SkeletonUtils.js` — three.js r160 `examples/jsm` 사본, `from 'three'` → `from './three.module.min.js'` 로 로컬 경로만 수정 (https://github.com/mrdoob/three.js/tree/r160, MIT).
- `vendor/meshopt_decoder.module.js` — meshoptimizer 0.18 (MIT) · three.js r160 `examples/jsm/libs` 사본. GLB 의 `EXT_meshopt_compression` 해제용.
