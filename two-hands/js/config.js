/*
 * 두 손 용사 대작전 · 마을 축제 지도판 — 선생님 설정 기본값
 * 수업 전에 이 파일의 낱말을 바꾸면 됩니다. (교사 메뉴에서 바꾼 값은 이 PC 브라우저에만 저장됩니다.)
 * Shift가 필요한 글자(ㄲ ㄸ ㅃ ㅆ ㅉ ㅒ ㅖ)는 교사 메뉴의 "Shift 글자 사용"을 켰을 때만 나옵니다.
 */
window.TWOHANDS_CONFIG = {
  // 선생님 메뉴 번호 (4자리). 화면 소스에서 보이는 값이라 아이들 실수 방지용입니다. 바꾸려면 여기만 고치세요.
  teacherPin: '0123',

  // 경적 언덕: 자모 8개(4칸 × 2)를 이 목록에서 겹치지 않게 돌려 가며 뽑습니다. (기본: 두벌식 기본 자리)
  jamo: ['ㅁ', 'ㄴ', 'ㅇ', 'ㄹ', 'ㅎ', 'ㅗ', 'ㅓ', 'ㅏ', 'ㅣ'],
  jamoShift: ['ㄲ', 'ㄸ', 'ㅃ', 'ㅆ', 'ㅉ'],

  // 빵집: 상자 그림과 짝이 정해져 있어 고정입니다.
  bakery: [
    { id: 'milk', word: '우유', box: 'sprites/box-milk.png', sign: 'sprites/milk.png' },
    { id: 'grape', word: '포도', box: 'sprites/box-grape.png', sign: 'sprites/grape.png' }
  ],
  bakeWord: '빵',

  // 구름 세탁소 ①② 물방울 속 그림 낱말 (그림이 있는 것만: 기존 우유·포도·기차·구름 그림)
  pictures: [
    { word: '우유', img: 'sprites/milk.png' },
    { word: '포도', img: 'sprites/grape.png' },
    { word: '기차', img: 'sprites/locomotive.png' },
    { word: '구름', img: 'sprites/cloud.png' }
  ],
  // 구름 세탁소 ③ 고쳐 쓰기 (도둑이 바꾼 글자 → 바른 글자)
  fixPairs: [['나모', '나무'], ['포두', '포도']],
  // 구름 세탁소 특급 주문: 오타 수리 3건
  fixPairsSpecial: [['우우', '우유'], ['기처', '기차'], ['구롬', '구름'], ['나모', '나무']],
  rainWord: '비',

  // 축제 광장: 띄어쓰기 구절 (고정)
  phrase: '모두 모여',

  // 비밀 차고
  carWord: '도둑', carWordShift: '꼬리',
  trackWords: ['기차', '버스', '사자'], trackWordsShift: ['토끼', '기차'],

  // 한/영 안내에 보여 줄 키 이름 (PC실 키보드 표기에 맞추세요. 예: '한/영', '한/A', '오른쪽 Alt')
  hanyeongLabel: '한/영'
};
