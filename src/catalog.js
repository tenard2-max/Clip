/** 다중 출처·다중 스타일 인물 + Grab3D 맞춤 갑옷 카탈로그 (CC0) */

/**
 * 인물 출처 사이트. UI 필터·표시용.
 * id는 CHARACTERS.sourceId 와 연결된다.
 */
export const CHARACTER_SOURCES = [
  { id: 'grab3d', label: 'Grab3D', url: 'https://grab3d.com/' },
  { id: 'quaternius', label: 'Quaternius', url: 'https://quaternius.com/' },
  { id: 'vibeassets', label: 'vibeassets', url: 'https://vibeassets.io/' },
  { id: 'vuena', label: 'Vuena', url: 'https://github.com/Vuena/free-low-poly-characters-cc0' },
  { id: 'kenney', label: 'Kenney', url: 'https://kenney.nl/' },
  { id: 'kaykit', label: 'KayKit', url: 'https://kaylousberg.itch.io/' },
  { id: 'polypizza', label: 'Poly Pizza', url: 'https://poly.pizza/' },
  { id: 'opengameart', label: 'OpenGameArt', url: 'https://opengameart.org/' },
  { id: 'cinevva', label: 'Cinevva', url: 'https://app.cinevva.com/' },
  { id: 'khronos', label: 'Khronos', url: 'https://github.com/KhronosGroup/glTF-Sample-Models' },
  { id: 'threejs', label: 'three.js', url: 'https://threejs.org/' },
  { id: 'modelviewer', label: 'model-viewer', url: 'https://modelviewer.dev/' },
  { id: 'babylon', label: 'Babylon.js', url: 'https://babylonjs.com/' },
  { id: 'founden', label: 'Founden', url: 'https://github.com/founden-bot/free-rigged-game-characters' },
  { id: 'papyszoo', label: 'Papyszoo', url: 'https://github.com/Papyszoo/CC0-Public-Domain-Models' },
  { id: 'polygonalmind', label: 'Polygonal Mind', url: 'https://polygonalmind.com/' },
  { id: 'quaternius_cdn', label: 'Quaternius CDN', url: 'https://quaternius.com/' },
  { id: 'scitizia', label: 'Scitizia', url: 'https://github.com/kayquer/scitizia-pessoas-64' },
  { id: 'nasa', label: 'NASA', url: 'https://nasa.gov/' },
  { id: 'jsdelivr_kaykit', label: 'jsDelivr KayKit', url: 'https://www.jsdelivr.com/' },
  // —— 고퀄 신규 5사이트 (치비/리얼 아바타급)
  { id: 'mint', label: 'Mint', url: 'https://mint.gg/' },
  { id: 'rocketbox', label: 'Rocketbox', url: 'https://github.com/microsoft/Microsoft-Rocketbox' },
  { id: 'almighty', label: 'Almighty', url: 'https://almighty.you/game-characters' },
  { id: 'talkingavatar', label: 'Talking Avatar', url: 'https://github.com/interviewflowai/talking-avatar' },
  { id: 'huggingface', label: 'Hugging Face', url: 'https://huggingface.co/datasets/codepawl/rocketbox-avatars-glb' },
  // —— 판타지·정교 신규 3사이트
  { id: 'meshy', label: 'Meshy', url: 'https://www.meshy.ai/' },
  { id: 'placebound', label: 'Placebound', url: 'https://github.com/dariuszparys/placebound-figures' },
  { id: 'stuffin3d', label: 'Stuffin3D', url: 'https://stuffin3d.com/' },
];

/**
 * style: realistic | stylized | blocky | cinematic | sample | chibi
 * file: public/models/characters/ 기준 상대 경로
 */
export const CHARACTERS = [
  // Grab3D
  { id: 'g3d_elf', name: '숲 엘프', file: 'elf.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_base', name: '베이스 남성', file: 'base_male.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼 · A-포즈' },
  { id: 'g3d_wizard', name: '마법사', file: 'wizard.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_witch', name: '마녀', file: 'witch.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_dwarf', name: '드워프', file: 'dwarf.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_orc', name: '오크', file: 'orc.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_dragonkin', name: '드래곤킨', file: 'dragonkin.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_barbarian', name: '바바리안', file: 'barbarian.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_rogue', name: '후드 로그', file: 'hooded_rogue.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_leather', name: '가죽갑옷 전사', file: 'leather_warrior.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_troll', name: '트롤', file: 'troll.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_goblin', name: '고블린', file: 'goblin.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_skel', name: '스켈레톤 워리어', file: 'skeleton_warrior.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_plague', name: '페스트 닥터', file: 'grab3d/plague-doctor.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },
  { id: 'g3d_vamp', name: '뱀파이어', file: 'grab3d/vampire.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '리얼' },

  // Quaternius
  { id: 'q_elf', name: '엘프 (LP)', file: 'quaternius/elf.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_wizard', name: '위자드 (LP)', file: 'quaternius/wizard.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_witch', name: '위치 (LP)', file: 'quaternius/witch.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_knight', name: '나이트 (LP)', file: 'quaternius/knight-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_knight_g', name: '황금 기사 (LP)', file: 'quaternius/knight-golden-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_knight_gf', name: '황금 여기사 (LP)', file: 'quaternius/knight-golden-female.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_viking_m', name: '바이킹 (LP)', file: 'quaternius/viking-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_viking_f', name: '바이킹 여성 (LP)', file: 'quaternius/viking-female.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_goblin', name: '고블린 (LP)', file: 'quaternius/goblin-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_pirate', name: '해적 (LP)', file: 'quaternius/pirate-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_ninja', name: '닌자 (LP)', file: 'quaternius/ninja-male.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_kimono', name: '기모노 (LP)', file: 'quaternius/kimono-female.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: '로우폴리' },
  { id: 'q_awoman', name: '애니 여성', file: 'quaternius/animated-woman.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: 'CC0 · 대기·걷기·달리기' },
  { id: 'q_awoman_s', name: '애니 여성 (스무스)', file: 'quaternius/animated-woman-smooth.glb', style: 'stylized', sourceId: 'quaternius', source: 'Quaternius', note: 'CC0 · 대기·걷기·달리기' },

  // vibeassets
  { id: 'v_gothic', name: '고딕 플레이트 기사', file: 'vibe/gothic_knight.glb', style: 'cinematic', sourceId: 'vibeassets', source: 'vibeassets', note: '시네마틱' },
  { id: 'v_manatarms', name: '맨앳암즈', file: 'vibe/manatarms.glb', style: 'cinematic', sourceId: 'vibeassets', source: 'vibeassets', note: '시네마틱' },
  { id: 'v_captain', name: '경비대장', file: 'vibe/captain.glb', style: 'cinematic', sourceId: 'vibeassets', source: 'vibeassets', note: '시네마틱' },
  { id: 'v_inquisitor', name: '심문관', file: 'vibe/inquisitor.glb', style: 'cinematic', sourceId: 'vibeassets', source: 'vibeassets', note: '시네마틱' },
  { id: 'v_demon', name: '데몬 레이스', file: 'vibe/demon_wraith.glb', style: 'cinematic', sourceId: 'vibeassets', source: 'vibeassets', note: '시네마틱' },

  // Vuena
  { id: 'b_hero', name: '히어로 (블록)', file: 'vuena/hero.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_knight', name: '나이트 (블록)', file: 'vuena/knight.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_wizard', name: '위자드 (블록)', file: 'vuena/wizard.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_princess', name: '프린세스 (블록)', file: 'vuena/princess.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_pirate', name: '해적 (블록)', file: 'vuena/pirate.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_astronaut', name: '우주비행사 (블록)', file: 'vuena/astronaut.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_robot', name: '로봇 (블록)', file: 'vuena/robot.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },
  { id: 'b_zombie', name: '좀비 (블록)', file: 'vuena/zombie.glb', style: 'blocky', sourceId: 'vuena', source: 'Vuena', note: '블록' },

  // Kenney
  { id: 'kn_a', name: '캐릭터 A', file: 'kenney/character-a.glb', style: 'blocky', sourceId: 'kenney', source: 'Kenney', note: '블록' },
  { id: 'kn_male', name: '미니 남성', file: 'kenney/character-male-a.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },
  { id: 'kn_female', name: '미니 여성', file: 'kenney/character-female-a.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },
  { id: 'kn_zombie', name: '좀비', file: 'kenney/character-zombie.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },
  { id: 'kn_soldier', name: '솔저', file: 'kenney/character-soldier.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },
  { id: 'kn_human', name: '휴먼', file: 'kenney/character-human.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },
  { id: 'kn_gamer', name: '게이머', file: 'kenney/character-gamer.glb', style: 'stylized', sourceId: 'kenney', source: 'Kenney', note: '미니' },

  // KayKit
  { id: 'kk_knight', name: 'KayKit 나이트', file: 'kaykit/Knight.glb', style: 'stylized', sourceId: 'kaykit', source: 'KayKit', note: '어드벤처' },
  { id: 'kk_rogue', name: 'KayKit 후드 로그', file: 'kaykit/Rogue_Hooded.glb', style: 'stylized', sourceId: 'kaykit', source: 'KayKit', note: '어드벤처' },

  // Poly Pizza
  { id: 'pp_1', name: 'Poly Pizza A', file: 'polypizza/kZ3DmIoGip.glb', style: 'stylized', sourceId: 'polypizza', source: 'Poly Pizza', note: 'CC0' },
  { id: 'pp_2', name: 'Poly Pizza B', file: 'polypizza/DgOCW9ZCRJ.glb', style: 'stylized', sourceId: 'polypizza', source: 'Poly Pizza', note: 'CC0' },
  { id: 'pp_3', name: 'Poly Pizza C', file: 'polypizza/c3Ibh9I3udk.glb', style: 'stylized', sourceId: 'polypizza', source: 'Poly Pizza', note: 'CC0' },

  // OpenGameArt (Kenney blocky)
  { id: 'oga_a', name: 'OGA 캐릭터 A', file: 'opengameart/character-a.glb', style: 'blocky', sourceId: 'opengameart', source: 'OpenGameArt', note: 'Kenney' },
  { id: 'oga_b', name: 'OGA 캐릭터 B', file: 'opengameart/character-b.glb', style: 'blocky', sourceId: 'opengameart', source: 'OpenGameArt', note: 'Kenney' },
  { id: 'oga_c', name: 'OGA 캐릭터 C', file: 'opengameart/character-c.glb', style: 'blocky', sourceId: 'opengameart', source: 'OpenGameArt', note: 'Kenney' },

  // Cinevva
  { id: 'cv_female', name: 'Cinevva 여성 A', file: 'cinevva/character-female-a-complete.glb', style: 'stylized', sourceId: 'cinevva', source: 'Cinevva', note: 'CC0' },
  { id: 'cv_casual', name: '캐주얼 여성', file: 'cinevva/Casual_Female.glb', style: 'stylized', sourceId: 'cinevva', source: 'Cinevva', note: '애니' },
  { id: 'cv_soldier', name: '모듈러 솔저', file: 'cinevva/modular_soldier.glb', style: 'stylized', sourceId: 'cinevva', source: 'Cinevva', note: '모듈러' },

  // Khronos
  { id: 'k_cesium', name: 'Cesium Man', file: 'khronos/CesiumMan.glb', style: 'sample', sourceId: 'khronos', source: 'Khronos', note: '샘플' },
  { id: 'k_fox', name: 'Fox', file: 'khronos/Fox.glb', style: 'sample', sourceId: 'khronos', source: 'Khronos', note: '샘플' },
  { id: 'k_brainstem', name: 'BrainStem', file: 'khronos/BrainStem.glb', style: 'sample', sourceId: 'khronos', source: 'Khronos', note: '샘플' },
  { id: 'k_rigged', name: 'Rigged Simple', file: 'khronos/RiggedSimple.glb', style: 'sample', sourceId: 'khronos', source: 'Khronos', note: '샘플' },

  // three.js
  { id: 't_robot', name: 'Robot Expressive', file: 'threejs/RobotExpressive.glb', style: 'sample', sourceId: 'threejs', source: 'three.js', note: '샘플' },

  // model-viewer
  { id: 'mv_robot', name: 'MV Robot', file: 'modelviewer/RobotExpressive.glb', style: 'sample', sourceId: 'modelviewer', source: 'model-viewer', note: '샘플' },

  // Babylon
  { id: 'bb_hv', name: 'HV Girl', file: 'babylon/HVGirl.glb', style: 'sample', sourceId: 'babylon', source: 'Babylon.js', note: '샘플' },

  // Founden
  { id: 'fd_orc', name: '오크 쿡', file: 'founden/orc-cook.glb', style: 'stylized', sourceId: 'founden', source: 'Founden', note: '리그' },

  // Papyszoo
  { id: 'pz_human', name: 'Animated Human', file: 'papyszoo/animated_human.glb', style: 'stylized', sourceId: 'papyszoo', source: 'Papyszoo', note: 'CC0' },
  { id: 'pz_male', name: 'Male F', file: 'papyszoo/character_male_f.glb', style: 'stylized', sourceId: 'papyszoo', source: 'Papyszoo', note: 'CC0' },
  { id: 'pz_female', name: 'Female A', file: 'papyszoo/character_female_a.glb', style: 'stylized', sourceId: 'papyszoo', source: 'Papyszoo', note: 'CC0' },

  // Polygonal Mind
  { id: 'pm_zombie', name: '아바타 좀비', file: 'polygonalmind/44_Zombie.glb', style: 'cinematic', sourceId: 'polygonalmind', source: 'Polygonal Mind', note: '아바타' },

  // Quaternius CDN (via Cinevva host)
  { id: 'qc_zombie', name: '큐브 좀비', file: 'quaternius_cdn/cube_zombie.glb', style: 'blocky', sourceId: 'quaternius_cdn', source: 'Quaternius CDN', note: '큐브월드' },
  { id: 'qc_cyber', name: '사이버펑크', file: 'quaternius_cdn/cyberpunk_character.glb', style: 'stylized', sourceId: 'quaternius_cdn', source: 'Quaternius CDN', note: '사이버' },
  { id: 'qc_soldier', name: '툰 솔저', file: 'quaternius_cdn/Character_Soldier.glb', style: 'stylized', sourceId: 'quaternius_cdn', source: 'Quaternius CDN', note: '툰' },
  { id: 'qc_shaun', name: '션', file: 'quaternius_cdn/Characters_Shaun.glb', style: 'stylized', sourceId: 'quaternius_cdn', source: 'Quaternius CDN', note: '좀비키트' },

  // Scitizia
  { id: 'sc_bento', name: 'Bento', file: 'scitizia/bento.glb', style: 'stylized', sourceId: 'scitizia', source: 'Scitizia', note: '로우폴리' },
  { id: 'sc_fiona', name: 'Fiona', file: 'scitizia/fiona.glb', style: 'stylized', sourceId: 'scitizia', source: 'Scitizia', note: '로우폴리' },
  { id: 'sc_caetano', name: 'Caetano', file: 'scitizia/caetano.glb', style: 'stylized', sourceId: 'scitizia', source: 'Scitizia', note: '로우폴리' },

  // NASA
  { id: 'nasa_astro', name: 'NASA 우주비행사', file: 'nasa/Astronaut.glb', style: 'sample', sourceId: 'nasa', source: 'NASA', note: '샘플' },

  // jsDelivr KayKit
  { id: 'jdk_barb', name: 'Barbarian (CDN)', file: 'jsdelivr_kaykit/Barbarian.glb', style: 'stylized', sourceId: 'jsdelivr_kaykit', source: 'jsDelivr KayKit', note: 'CDN' },
  { id: 'jdk_rogue', name: 'Rogue (CDN)', file: 'jsdelivr_kaykit/Rogue.glb', style: 'stylized', sourceId: 'jsdelivr_kaykit', source: 'jsDelivr KayKit', note: 'CDN' },
  { id: 'jdk_mage', name: 'Mage (CDN)', file: 'jsdelivr_kaykit/Mage.glb', style: 'stylized', sourceId: 'jsdelivr_kaykit', source: 'jsDelivr KayKit', note: 'CDN' },

  // —— Mint (치비·요정·애니 · 고퀄 스타일라이즈)
  { id: 'mint_chibi_elf', name: '치비 엘프', file: 'mint/chibi-elf-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 치비' },
  { id: 'mint_chibi_princess', name: '치비 공주', file: 'mint/chibi-princess-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 치비' },
  { id: 'mint_chibi_girl', name: '치비 걸', file: 'mint/chibi-girl-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 치비' },
  { id: 'mint_chibi_wizard', name: '치비 위자드', file: 'mint/chibi-wizard-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 치비' },
  { id: 'mint_chibi_knight', name: '치비 나이트', file: 'mint/chibi-knight-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 치비' },
  { id: 'mint_fairy', name: '카툰 페어리', file: 'mint/cartoon-fairy-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 요정' },
  { id: 'mint_forest_fairy', name: '숲 페어리', file: 'mint/forest-fairy-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄 요정' },
  { id: 'mint_princess', name: '판타지 공주', file: 'mint/fantasy-princess-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '고퀄' },
  { id: 'mint_anime_princess', name: '애니 공주', file: 'mint/anime-princess-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니' },
  { id: 'mint_anime_prince', name: '애니 왕자', file: 'mint/anime-prince-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니' },
  { id: 'mint_anime_mage', name: '애니 메이지 걸', file: 'mint/anime-mage-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_anime_warrior', name: '애니 워리어 걸', file: 'mint/anime-warrior-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_anime_elf', name: '애니 엘프 걸', file: 'mint/anime-elf-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_fantasy_queen', name: '판타지 여왕', file: 'mint/fantasy-queen-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_anime_knight_g', name: '애니 여기사', file: 'mint/anime-knight-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_anime_archer', name: '애니 아처 걸', file: 'mint/anime-archer-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_cartoon_princess', name: '카툰 공주', file: 'mint/cartoon-princess-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_cute_anime_girl', name: '큐트 애니 걸', file: 'mint/cute-anime-girl-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_lp_princess', name: '로우폴리 공주', file: 'mint/low-poly-princess.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_magical_girl', name: '치비 마법소녀', file: 'mint/chibi-anime-magical-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '애니 공주풍' },
  { id: 'mint_elf_mage', name: '엘프 메이지', file: 'mint/elf-mage-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '판타지 정교' },
  { id: 'mint_sorceress', name: '여성 소서리스', file: 'mint/female-sorceress.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '판타지 정교' },
  { id: 'mint_elf_warrior', name: '엘프 워리어', file: 'mint/female-elf-warrior.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '판타지 정교' },
  { id: 'mint_fantasy_knight', name: '판타지 기사', file: 'mint/armored-fantasy-knight.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '판타지 정교' },

  // —— Meshy (정교 판타지 데몬)
  { id: 'meshy_sorcerer', name: '데몬 소서러', file: 'meshy/demon_sorcerer.glb', style: 'cinematic', sourceId: 'meshy', source: 'Meshy', note: '판타지 · 리그' },
  { id: 'meshy_brute', name: '데몬 브루트', file: 'meshy/demon_brute.glb', style: 'cinematic', sourceId: 'meshy', source: 'Meshy', note: '판타지 · 리그' },
  { id: 'meshy_imp', name: '임프 데몬', file: 'meshy/imp_demon.glb', style: 'cinematic', sourceId: 'meshy', source: 'Meshy', note: '판타지 · 리그' },
  { id: 'meshy_wraith', name: '데몬 레이스', file: 'meshy/demon_wraith.glb', style: 'cinematic', sourceId: 'meshy', source: 'Meshy', note: '판타지 · 리그' },

  // —— Placebound (보드게임풍 판타지 피겨)
  { id: 'pb_knight', name: '플레이스바운드 기사', file: 'placebound/knight.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_valkyrie', name: '발키리', file: 'placebound/valkyrie.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_wizard', name: '위자드', file: 'placebound/wizard.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_sorceress', name: '소서리스', file: 'placebound/sorceress.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_dragon', name: '드래곤', file: 'placebound/dragon.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_djinni', name: '지니', file: 'placebound/djinni.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_phoenix', name: '피닉스', file: 'placebound/phoenix.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },
  { id: 'pb_golem', name: '골렘', file: 'placebound/golem.glb', style: 'stylized', sourceId: 'placebound', source: 'Placebound', note: '판타지 피겨' },

  // —— Stuffin3D (정교 PBR 판타지 RPG)
  { id: 's3d_archmage', name: '아케인 아크메이지', file: 'stuffin3d/arcane-archmage.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_paladin', name: '던 팔라딘', file: 'stuffin3d/dawn-paladin.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_rogue', name: '섀도우 로그', file: 'stuffin3d/shadow-rogue.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_dragon', name: '틸 드래곤 워리어', file: 'stuffin3d/teal-dragon-warrior.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_warrior', name: '휴먼 워리어', file: 'stuffin3d/human-warrior-tpose.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_cleric', name: '디바인 클레릭', file: 'stuffin3d/divine-cleric.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_archer', name: '하프엘프 아처', file: 'stuffin3d/half-elf-archer.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_barb', name: '바바리안 워리어', file: 'stuffin3d/barbarian-warrior.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },
  { id: 's3d_radiant', name: '라디언트 팔라딘', file: 'stuffin3d/radiant-paladin.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '판타지 정교' },

  // —— Grab3D HD 추가 판타지
  { id: 'g3d_fknight', name: '여성 기사 HD', file: 'grab3d_hd/female_knight.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '4K 판타지' },
  { id: 'g3d_samurai', name: '사무라이 HD', file: 'grab3d_hd/samurai.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '4K 판타지' },
  { id: 'g3d_kunoichi', name: '쿠노이치 HD', file: 'grab3d_hd/kunoichi.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '4K 판타지' },
  { id: 'g3d_xmas_elf', name: '크리스마스 엘프 HD', file: 'grab3d_hd/christmas_elf_girl.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '4K 판타지' },

  // —— Microsoft Rocketbox (MIT · 리서치급 휴머노이드)
  { id: 'rb_f_adult', name: '성인 여성', file: 'rocketbox/female-adult-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT · 리그' },
  { id: 'rb_m_adult', name: '성인 남성', file: 'rocketbox/male-adult-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT · 리그' },
  { id: 'rb_f_child', name: '여아', file: 'rocketbox/female-child-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT · 아동' },
  { id: 'rb_m_child', name: '남아', file: 'rocketbox/male-child-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT · 아동' },
  { id: 'rb_f_child2', name: '여아 2', file: 'rocketbox/female-child-02.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT · 아동' },
  { id: 'rb_biz_f', name: '비즈니스 여성', file: 'rocketbox/business-female-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT' },
  { id: 'rb_sports_f', name: '스포츠 여성', file: 'rocketbox/sports-female-01.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT' },
  { id: 'rb_fire_m', name: '소방관', file: 'rocketbox/fire-male-02.glb', style: 'realistic', sourceId: 'rocketbox', source: 'Rocketbox', note: 'MIT' },

  // —— Almighty (CC0 · PBR 게임 캐릭터)
  { id: 'al_orc', name: '오크 쿡', file: 'almighty/orc-cook.glb', style: 'cinematic', sourceId: 'almighty', source: 'Almighty', note: 'PBR · 애니' },
  { id: 'al_boar', name: '워 보어', file: 'almighty/war-boar.glb', style: 'cinematic', sourceId: 'almighty', source: 'Almighty', note: 'PBR · 사족' },

  // —— Talking Avatar (MIT · Rocketbox 기반 웹 아바타)
  { id: 'ta_female', name: '토킹 여성', file: 'talkingavatar/female.glb', style: 'realistic', sourceId: 'talkingavatar', source: 'Talking Avatar', note: 'MIT · 블렌드셰이프' },
  { id: 'ta_male', name: '토킹 남성', file: 'talkingavatar/male.glb', style: 'realistic', sourceId: 'talkingavatar', source: 'Talking Avatar', note: 'MIT · 블렌드셰이프' },

  // —— Hugging Face Rocketbox GLB 팩
  { id: 'hf_f10', name: 'HF 성인 여성 10', file: 'huggingface/female-adult-10.glb', style: 'realistic', sourceId: 'huggingface', source: 'Hugging Face', note: 'MIT · meshopt' },
  { id: 'pick_stuffin3d_ninja_dark', name: 'Ninja Dark', file: 'stuffin3d/ninja-dark.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '피커 8.79MB' },
  { id: 'pick_grab3d_female_soldier', name: 'Female Soldier', file: 'grab3d/female-soldier.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 29.58MB' },
  { id: 'pick_grab3d_elf_toymaker', name: 'Elf Toymaker', file: 'grab3d/elf-toymaker.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 27.37MB' },
  { id: 'pick_grab3d_christmas_elf', name: 'Christmas Elf', file: 'grab3d/christmas-elf.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 21.54MB' },
  { id: 'pick_grab3d_krampus', name: 'Krampus', file: 'grab3d/krampus.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 32.54MB' },
  { id: 'pick_grab3d_woman_in_sweater', name: 'Woman In Sweater', file: 'grab3d/woman-in-sweater.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 31.42MB' },
  { id: 'pick_grab3d_santa_claus', name: 'Santa Claus', file: 'grab3d/santa-claus.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 25.45MB' },
  { id: 'pick_grab3d_mummy', name: 'Mummy', file: 'grab3d/mummy.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 31.17MB' },
  { id: 'pick_grab3d_astronaut_in_spacesuit', name: 'Astronaut In Spacesuit', file: 'grab3d/astronaut-in-spacesuit.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 27.03MB' },
  { id: 'pick_grab3d_female_pilot', name: 'Female Pilot', file: 'grab3d/female-pilot.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 26.68MB' },
  { id: 'pick_grab3d_female_mechanic', name: 'Female Mechanic', file: 'grab3d/female-mechanic.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 23.66MB' },
  { id: 'pick_grab3d_teen_girl', name: 'Teen Girl', file: 'grab3d/teen-girl.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 23.55MB' },
  { id: 'pick_grab3d_farmer_woman', name: 'Farmer Woman', file: 'grab3d/farmer-woman.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 22.82MB' },
  { id: 'pick_grab3d_jungle_explorer', name: 'Jungle Explorer', file: 'grab3d/jungle-explorer.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 22.62MB' },
  { id: 'pick_grab3d_steampunk_inventor', name: 'Steampunk Inventor', file: 'grab3d/steampunk-inventor.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 21.7MB' },
  { id: 'pick_grab3d_mrs_claus', name: 'Mrs Claus', file: 'grab3d/mrs-claus.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 20.62MB' },
  { id: 'pick_grab3d_teacher', name: 'Teacher', file: 'grab3d/teacher.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 19.89MB' },
  { id: 'pick_grab3d_hoodie_teen', name: 'Hoodie Teen', file: 'grab3d/hoodie-teen.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 19.18MB' },
  { id: 'pick_grab3d_female_athlete', name: 'Female Athlete', file: 'grab3d/female-athlete.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 15.63MB' },
  { id: 'pick_grab3d_boxer', name: 'Boxer', file: 'grab3d/boxer.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 15.46MB' },
  { id: 'pick_grab3d_chef_woman', name: 'Chef Woman', file: 'grab3d/chef-woman.glb', style: 'realistic', sourceId: 'grab3d', source: 'Grab3D', note: '피커 12.02MB' },
  { id: 'pick_stuffin3d_samurai_armor_kabuto', name: 'Samurai Armor Kabuto', file: 'stuffin3d/samurai-armor-kabuto.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '피커 13.08MB' },
  { id: 'pick_stuffin3d_druid_elf', name: 'Druid Elf', file: 'stuffin3d/druid-elf.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '피커 12.76MB' },
  { id: 'pick_stuffin3d_sylvan_elf_rogue', name: 'Sylvan Elf Rogue', file: 'stuffin3d/sylvan-elf-rogue.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '피커 12.34MB' },
  { id: 'pick_stuffin3d_elven_mage', name: 'Elven Mage', file: 'stuffin3d/elven-mage.glb', style: 'cinematic', sourceId: 'stuffin3d', source: 'Stuffin3D', note: '피커 10.78MB' },
  { id: 'pick_mint_indian_maharaja_king', name: 'Indian Maharaja King', file: 'mint/indian-maharaja-king.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 3.01MB' },
  { id: 'pick_mint_indian_maharani_queen', name: 'Indian Maharani Queen', file: 'mint/indian-maharani-queen.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.89MB' },
  { id: 'pick_mint_female_samurai_warrior', name: 'Female Samurai Warrior', file: 'mint/female-samurai-warrior.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.7MB' },
  { id: 'pick_mint_samurai_warrior_character', name: 'Samurai Warrior Character', file: 'mint/samurai-warrior-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.48MB' },
  { id: 'pick_mint_robot_soldier', name: 'Robot Soldier', file: 'mint/robot-soldier.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.37MB' },
  { id: 'pick_mint_female_soldier_in_camouflage', name: 'Female Soldier In Camouflage', file: 'mint/female-soldier-in-camouflage.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.3MB' },
  { id: 'pick_mint_anime_mecha_girl', name: 'Anime Mecha Girl', file: 'mint/anime-mecha-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '피커 2.28MB' },
  { id: 'pick_mint_anime_mecha_pilot_girl', name: 'Anime Mecha Pilot Girl', file: 'mint/anime-mecha-pilot-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '피커 2.26MB' },
  { id: 'pick_mint_army_soldier_in_desert_camouflage', name: 'Army Soldier In Desert Camouflage', file: 'mint/army-soldier-in-desert-camouflage.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.2MB' },
  { id: 'pick_mint_mermaid_character', name: 'Mermaid Character', file: 'mint/mermaid-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.17MB' },
  { id: 'pick_mint_ancient_chinese_warrior', name: 'Ancient Chinese Warrior', file: 'mint/ancient-chinese-warrior.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.15MB' },
  { id: 'pick_mint_cyber_samurai_character', name: 'Cyber Samurai Character', file: 'mint/cyber-samurai-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.09MB' },
  { id: 'pick_mint_gothic_anime_girl', name: 'Gothic Anime Girl', file: 'mint/gothic-anime-girl.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '피커 2.07MB' },
  { id: 'pick_mint_stylized_samurai_character', name: 'Stylized Samurai Character', file: 'mint/stylized-samurai-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.03MB' },
  { id: 'pick_mint_dark_elf_warrior', name: 'Dark Elf Warrior', file: 'mint/dark-elf-warrior.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.03MB' },
  { id: 'pick_mint_anubis_warrior_character', name: 'Anubis Warrior Character', file: 'mint/anubis-warrior-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.01MB' },
  { id: 'pick_mint_singer_character', name: 'Singer Character', file: 'mint/singer-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 3.06MB' },
  { id: 'pick_mint_scarecrow_character', name: 'Scarecrow Character', file: 'mint/scarecrow-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 3.0MB' },
  { id: 'pick_mint_1920s_flapper_woman', name: '1920S Flapper Woman', file: 'mint/1920s-flapper-woman.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.77MB' },
  { id: 'pick_mint_japanese_man_in_kimono', name: 'Japanese Man In Kimono', file: 'mint/japanese-man-in-kimono.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.6MB' },
  { id: 'pick_mint_indonesian_woman_in_kebaya', name: 'Indonesian Woman In Kebaya', file: 'mint/indonesian-woman-in-kebaya.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.57MB' },
  { id: 'pick_mint_merman_character', name: 'Merman Character', file: 'mint/merman-character.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.48MB' },
  { id: 'pick_mint_japanese_geisha_character', name: 'Japanese Geisha Character', file: 'mint/japanese-geisha-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.43MB' },
  { id: 'pick_mint_toddler_character', name: 'Toddler Character', file: 'mint/toddler-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.34MB' },
  { id: 'pick_mint_cheerleader_character', name: 'Cheerleader Character', file: 'mint/cheerleader-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.31MB' },
  { id: 'pick_mint_librarian_character', name: 'Librarian Character', file: 'mint/librarian-character.glb', style: 'cinematic', sourceId: 'mint', source: 'Mint', note: '피커 2.17MB' },
  { id: 'pick_mint_korean_woman_in_casual_clothes', name: 'Korean Woman In Casual Clothes', file: 'mint/korean-woman-in-casual-clothes.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.12MB' },
  { id: 'pick_mint_cartoon_arab_man_character', name: 'Cartoon Arab Man Character', file: 'mint/cartoon-arab-man-character.glb', style: 'chibi', sourceId: 'mint', source: 'Mint', note: '피커 2.11MB' },
  { id: 'pick_mint_ottoman_sultan_character', name: 'Ottoman Sultan Character', file: 'mint/ottoman-sultan-character.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.1MB' },
  { id: 'pick_mint_elderly_asian_woman', name: 'Elderly Asian Woman', file: 'mint/elderly-asian-woman.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.01MB' },
  { id: 'pick_mint_female_knight_in_armor', name: 'Female Knight In Armor', file: 'mint/female-knight-in-armor.glb', style: 'realistic', sourceId: 'mint', source: 'Mint', note: '피커 2.02MB' },
];

export const STYLE_FILTERS = [
  { id: 'all', label: '전체' },
  { id: 'picker', label: '피커추가' },
  { id: 'chibi', label: '치비고퀄' },
  { id: 'realistic', label: '리얼' },
  { id: 'stylized', label: '로우폴리' },
  { id: 'cinematic', label: '시네마틱' },
  { id: 'blocky', label: '블록' },
  { id: 'sample', label: '샘플' },
];

/**
 * 슬롯 표시 이름과 기본 크기 비율.
 * 본 이름 매칭은 src/fit.js 가 담당한다. 여기 적힌 bones 는 예전 후보 목록으로,
 * 로더가 공백·점을 지운 뒤의 이름(`Bip01_L_Hand`, `FistL`)까지 포괄하지 못했다.
 */
export const SLOT_CONFIG = {
  helmet: {
    label: '투구',
    bones: ['Head', 'mixamorigHead', 'mixamorig:Head', 'head', 'HeadTop_End', 'Bip01 Head', 'Bip01_Head'],
    sizeRatio: 0.22,
    offset: [0, 0.06, 0],
  },
  chest: {
    label: '흉갑',
    bones: ['Spine2', 'Spine1', 'Spine', 'mixamorigSpine2', 'mixamorig:Spine2', 'Chest', 'Bip01 Spine2'],
    sizeRatio: 0.45,
    offset: [0, 0, 0],
  },
  legs: {
    label: '장갑',
    bones: ['LeftHand', 'mixamorigLeftHand', 'mixamorig:LeftHand', 'Hand_L', 'Bip01 L Hand'],
    sizeRatio: 0.12,
    offset: [0, 0, 0],
  },
  shield: {
    label: '방패',
    bones: ['LeftHand', 'mixamorigLeftHand', 'mixamorig:LeftHand', 'Hand_L', 'Bip01 L Hand'],
    sizeRatio: 0.35,
    offset: [0.05, 0, 0.05],
  },
  weapon: {
    label: '무기',
    bones: ['RightHand', 'mixamorigRightHand', 'mixamorig:RightHand', 'Hand_R', 'Bip01 R Hand'],
    sizeRatio: 0.55,
    offset: [0, 0, 0],
  },
};

export const ARMOR = [
  { id: 'knight_helm', name: '기사 투구', slot: 'helmet', file: 'helmet/knight_helm.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'great_helm', name: '그레이트 헬름', slot: 'helmet', file: 'helmet/great_helm.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'viking_helm', name: '바이킹 투구', slot: 'helmet', file: 'helmet/viking_helm.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'breastplate', name: '강철 흉갑', slot: 'chest', file: 'chest/breastplate.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'chainmail', name: '체인메일', slot: 'chest', file: 'chest/chainmail.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'pauldron', name: '폴드론', slot: 'chest', file: 'chest/pauldron.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'armored_knight_set', name: '기사 풀플레이트', slot: 'chest', file: 'chest/armored_knight_set.glb', mode: 'outfit', source: 'Grab3D CC0' },
  { id: 'female_knight_set', name: '여성 기사 풀플레이트', slot: 'chest', file: 'chest/female_knight_set.glb', mode: 'outfit', source: 'Grab3D CC0' },
  { id: 'gauntlet', name: '건틀릿', slot: 'legs', file: 'legs/gauntlet.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'kite_shield', name: '카이트 실드', slot: 'shield', file: 'shield/kite_shield.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'round_shield', name: '라운드 실드', slot: 'shield', file: 'shield/round_shield.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'heater_shield', name: '타워 실드', slot: 'shield', file: 'shield/tower_shield.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'buckler', name: '버클러', slot: 'shield', file: 'shield/buckler.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'longsword', name: '롱소드', slot: 'weapon', file: 'weapon/longsword_stylized.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'broadsword', name: '숏소드', slot: 'weapon', file: 'weapon/short_sword.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'claymore', name: '플레일', slot: 'weapon', file: 'weapon/flail.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'rapier', name: '레이피어', slot: 'weapon', file: 'weapon/rapier.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'scimitar', name: '마체테', slot: 'weapon', file: 'weapon/machete.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'katana', name: '카타나', slot: 'weapon', file: 'weapon/katana.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'axe', name: '핸드 액스', slot: 'weapon', file: 'weapon/hand_axe.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'battleaxe', name: '배틀액스', slot: 'weapon', file: 'weapon/battle_axe_stylized.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'mace', name: '메이스', slot: 'weapon', file: 'weapon/mace_stylized.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'warhammer', name: '워해머', slot: 'weapon', file: 'weapon/war_hammer.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'spear', name: '창', slot: 'weapon', file: 'weapon/spear_stylized.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'halberd', name: '할버드', slot: 'weapon', file: 'weapon/halberd_stylized.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'pike', name: '파이크', slot: 'weapon', file: 'weapon/pike.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'dagger', name: '단검', slot: 'weapon', file: 'weapon/dagger.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'knife', name: '투척 나이프', slot: 'weapon', file: 'weapon/throwing_knife.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'staff', name: '스태프', slot: 'weapon', file: 'weapon/staff.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'wizard_staff', name: '마법사 지팡이', slot: 'weapon', file: 'weapon/wizard_staff.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'bow', name: '활', slot: 'weapon', file: 'weapon/bow.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'longbow', name: '롱보우', slot: 'weapon', file: 'weapon/longbow.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'crossbow', name: '석궁', slot: 'weapon', file: 'weapon/crossbow.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'quiver', name: '화살통', slot: 'weapon', file: 'weapon/quiver.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'club', name: '클럽', slot: 'weapon', file: 'weapon/club.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'scythe', name: '사이드', slot: 'weapon', file: 'weapon/scythe.glb', mode: 'attach', source: 'Grab3D CC0' },
  { id: 'trident', name: '트라이던트', slot: 'weapon', file: 'weapon/trident.glb', mode: 'attach', source: 'Grab3D CC0' },
];

export const ARMOR_TARGET_COUNT = 50;

export function armorBySlot(slot) {
  return ARMOR.filter((item) => item.slot === slot);
}

export function getArmor(id) {
  return ARMOR.find((item) => item.id === id) ?? null;
}

export function charactersByStyle(style) {
  if (!style || style === 'all') return CHARACTERS;
  return CHARACTERS.filter((c) => c.style === style);
}

export function filterCharacters({ style = 'all', sourceId = 'all', hiddenIds = [] } = {}) {
  const hidden = new Set(hiddenIds);
  return CHARACTERS.filter((c) => {
    if (hidden.has(c.id)) return false;
    if (style === 'picker') {
      if (!String(c.id).startsWith('pick_') && !String(c.note ?? '').startsWith('피커')) return false;
    } else if (style !== 'all' && c.style !== style) {
      return false;
    }
    if (sourceId !== 'all' && c.sourceId !== sourceId) return false;
    return true;
  });
}

export function getCharacter(id) {
  return CHARACTERS.find((c) => c.id === id) ?? null;
}

/**
 * Vite base가 `./` 여도 public 파일이 페이지 기준으로 열린다.
 * Android WebView(https://localhost)에서는 절대 주소로 풀어
 * XHR·fetch가 상대 경로를 잘못 붙이지 않게 한다.
 */
export function publicAsset(path) {
  const base = import.meta.env?.BASE_URL ?? './';
  const relative = `${base}${String(path).replace(/^\//, '')}`;
  const baseHref = globalThis.document?.baseURI;
  if (!baseHref || baseHref === 'about:blank') return relative;
  try {
    return new URL(relative, baseHref).href;
  } catch {
    return relative;
  }
}

export function characterUrl(file) {
  return publicAsset(`models/characters/${file}`);
}

/** 인게임 선택 화면에 쓰는 기본 초상. public/portraits/{id}.webp */
export function portraitUrl(id) {
  return publicAsset(`portraits/${id}.webp`);
}

export function armorUrl(file) {
  return publicAsset(`models/armor/${file}`);
}

export function sourcesWithCharacters() {
  const counts = new Map();
  for (const c of CHARACTERS) {
    counts.set(c.sourceId, (counts.get(c.sourceId) ?? 0) + 1);
  }
  return CHARACTER_SOURCES.map((s) => ({ ...s, count: counts.get(s.id) ?? 0 })).filter((s) => s.count > 0);
}

/** 달리기 게임에 쓸 수 있는(대개 리그·애니 포함) 출처 */
export const RUNNABLE_SOURCE_IDS = new Set([
  'quaternius',
  'quaternius_cdn',
  'vuena',
  'kaykit',
  'jsdelivr_kaykit',
  'vibeassets',
  'meshy',
  'almighty',
  'kenney',
  'cinevva',
  'papyszoo',
  'opengameart',
  'khronos',
  'threejs',
  'babylon',
  'founden',
  'modelviewer',
]);

export function runnableCharacters(hiddenIds = []) {
  const hidden = new Set(hiddenIds);
  return CHARACTERS.filter(
    (c) => RUNNABLE_SOURCE_IDS.has(c.sourceId) && !hidden.has(c.id),
  );
}
