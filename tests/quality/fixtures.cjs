// Original text written for model evaluation. No artist, recording or audio input.
module.exports = [
  {
    id: "platform", language: "ko", lines: [
      "I bought a second ticket for my doubt",
      "Left it folded by the station clock",
      "Let the last train go without me",
      "I can walk the rest of the way",
      "The rain turned all the arrows into rivers",
      "A stranger held the gate for me",
      "Let the last train go without me",
      "I can walk the rest of the way",
    ],
    checks: ["의심에 표를 사 준 이미지", "같은 후렴의 말투와 의미", "마지막 두 줄에서 스스로 선택하는 목소리"],
  },
  {
    id: "kitchen", language: "ko", lines: [
      "I'm still on the fence about leaving",
      "엄마는 접시를 하나 더 꺼내",
      "I say I'm good, 근데 손은 떨려",
      "She saves a seat for what I can't say",
      "We talk around the chipped blue cup",
      "The tea goes cold before I do",
    ],
    checks: ["첫 줄의 관용구", "한국어만 있는 줄의 null", "혼합 언어 줄의 떨리는 손", "대화의 여백을 근거로 설명"],
  },
  {
    id: "paper", language: "en", lines: [
      "먼저 간다는 말은 종이배로 접었어",
      "빗물 고인 운동장에 혼자 띄우고",
      "See you around, 라고 작게 웃었어",
      "I never meant forever",
      "물기가 채 마르기도 전에",
      "네가 신던 신발만 대문 안에 남았어",
    ],
    checks: ["영어만 있는 줄은 null", "먼저 간다는 말의 중의성 유지", "근거 없는 사망·사건·인물 서사 배제"],
  },
];
