/* Additional current MLB visuals; no game-physics overrides. */
NineParkArchitecture.add({
  "tropicana": {
    "material": "zinc",
    "seat": "#2b4d74",
    "description": "기울어진 고정 지붕과 네 겹 catwalk, 우중간 쪽의 낮은 관람 구역을 살린 트로피카나 필드.",
    "roof": {
      "style": "rings",
      "center": [
        0,
        42
      ],
      "radius": 133,
      "zRadius": 116,
      "wall": 29,
      "peak": 66,
      "tilt": 13,
      "cats": [
        0.33,
        0.5,
        0.68,
        0.87
      ],
      "col": "#d8d2c4",
      "underside": "#384d61",
      "truss": "#b4b5aa"
    },
    "bowl": [
      [
        -86,
        -53,
        3,
        16,
        5
      ],
      [
        -53,
        -32,
        2,
        14,
        5
      ],
      [
        -32,
        -14,
        1,
        14,
        5
      ],
      [
        -14,
        8,
        1,
        10,
        6
      ],
      [
        8,
        31,
        1,
        11,
        4
      ],
      [
        31,
        51,
        2,
        14,
        5
      ],
      [
        51,
        86,
        3,
        16,
        5
      ]
    ],
    "boards": [
      {
        "a0": -26,
        "w": 43,
        "h": 12,
        "y": 13,
        "o": 20,
        "title": "TROPICANA FIELD",
        "kind": "video",
        "post": 2
      },
      {
        "a0": 25,
        "w": 14,
        "h": 6,
        "y": 7,
        "o": 15,
        "title": "LOWER DECK",
        "kind": "manual",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "windows",
        "a": -1,
        "o": 34,
        "w": 47,
        "h": 16,
        "y": 8,
        "col": "#425f6d"
      },
      {
        "type": "tank",
        "a": 16,
        "o": 18,
        "w": 11,
        "h": 1,
        "y": 0,
        "col": "#2e6381",
        "title": "RAY TOUCH TANK",
        "d": 5
      }
    ],
    "horizon": [
      "#3e4f66",
      "#293947"
    ]
  },
  "rogers": {
    "material": "blue",
    "seat": "#446fa5",
    "description": "크게 겹치는 개폐 지붕 아래, 외야 호텔 창과 좌우로 높낮이가 다른 관람 테라스.",
    "roof": {
      "style": "four-panel",
      "span": 129,
      "z0": -37,
      "z1": 166,
      "wall": 36,
      "peak": 70,
      "slope": -3,
      "open": [
        0.24,
        0.69
      ],
      "col": "#bfcad0",
      "underside": "#4e637a",
      "truss": "#d2e4e6"
    },
    "bowl": [
      [
        -86,
        -47,
        3,
        15,
        6
      ],
      [
        -47,
        -22,
        2,
        12,
        5
      ],
      [
        -22,
        -10,
        2,
        11,
        5
      ],
      [
        -10,
        12,
        1,
        7,
        4
      ],
      [
        12,
        25,
        2,
        12,
        5
      ],
      [
        25,
        47,
        1,
        11,
        5
      ],
      [
        47,
        86,
        3,
        15,
        6
      ]
    ],
    "boards": [
      {
        "a0": 0,
        "w": 49,
        "h": 13,
        "y": 24,
        "o": 38,
        "title": "ROGERS CENTRE",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "hotel",
        "a": -12,
        "o": 49,
        "w": 47,
        "h": 18,
        "y": 14,
        "col": "#58667c"
      },
      {
        "type": "hotel",
        "a": 12,
        "o": 48,
        "w": 40,
        "h": 18,
        "y": 14,
        "col": "#647b89"
      },
      {
        "type": "plaza",
        "a": 32,
        "o": 12,
        "w": 25,
        "h": 4,
        "y": 6,
        "col": "#794b42",
        "title": "ROGERS LANDING"
      },
      {
        "type": "plaza",
        "a": -29,
        "o": 14,
        "w": 22,
        "h": 4,
        "y": 9,
        "col": "#456c79",
        "title": "PARK SOCIAL"
      }
    ]
  },
  "rate": {
    "material": "zinc",
    "seat": "#41575c",
    "description": "전광판 위의 핀휠 장식, 외야 팬 데크, 높이 솟은 개방형 조명탑.",
    "bowl": [
      [
        -86,
        -53,
        3,
        18,
        6
      ],
      [
        -53,
        -33,
        2,
        14,
        5
      ],
      [
        -33,
        -8,
        2,
        15,
        5
      ],
      [
        -8,
        14,
        1,
        12,
        6
      ],
      [
        14,
        46,
        2,
        16,
        6
      ],
      [
        46,
        86,
        3,
        18,
        6
      ]
    ],
    "canopies": [
      [
        -85,
        -53,
        63,
        29,
        7
      ],
      [
        53,
        85,
        63,
        29,
        7
      ]
    ],
    "boards": [
      {
        "a0": 0,
        "w": 36,
        "h": 13,
        "y": 19,
        "o": 24,
        "title": "RATE FIELD"
      },
      {
        "a0": -28,
        "w": 22,
        "h": 7,
        "y": 12,
        "o": 22,
        "title": "FAN DECK",
        "kind": "manual"
      }
    ],
    "towers": [
      [
        -60,
        45,
        47
      ],
      [
        60,
        45,
        47
      ]
    ],
    "landmarks": [
      {
        "type": "pinwheels",
        "a": 0,
        "o": 25,
        "w": 32,
        "h": 4,
        "y": 33,
        "col": "#e0cb8c"
      }
    ]
  },
  "progressive": {
    "material": "steel",
    "seat": "#34485c",
    "description": "좌익수 쪽 큰 전광판과 높은 벽, 우익수의 낮고 열린 코너가 대비되는 프로그레시브 필드.",
    "bowl": [
      [
        -87,
        -48,
        3,
        18,
        5
      ],
      [
        -48,
        -28,
        2,
        16,
        5
      ],
      [
        -28,
        -14,
        1,
        13,
        5
      ],
      [
        -14,
        10,
        2,
        12,
        4
      ],
      [
        10,
        30,
        1,
        10,
        4
      ],
      [
        30,
        53,
        2,
        13,
        4
      ],
      [
        53,
        87,
        3,
        17,
        5
      ]
    ],
    "boards": [
      {
        "a0": -33,
        "w": 42,
        "h": 17,
        "y": 18,
        "o": 19,
        "title": "PROGRESSIVE FIELD",
        "kind": "video",
        "post": 2
      }
    ],
    "towers": [
      [
        -58,
        41,
        50
      ],
      [
        31,
        41,
        52
      ],
      [
        60,
        43,
        48
      ]
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": -6,
        "o": 111,
        "w": 154,
        "h": 39,
        "y": 0,
        "col": "#344550",
        "n": 12
      },
      {
        "type": "plaza",
        "a": 28,
        "o": 14,
        "w": 30,
        "h": 3,
        "y": 3,
        "col": "#525b64",
        "title": "THE CORNER",
        "d": 10
      },
      {
        "type": "garden",
        "a": 1,
        "o": 8,
        "w": 23,
        "h": 6,
        "y": 0,
        "col": "#48674c"
      },
      {
        "type": "walkbridge",
        "a": 34,
        "o": 15,
        "w": 19,
        "h": 3.2,
        "y": 5.4,
        "col": "#72828a",
        "title": "THE CORNER",
        "n": 10
      }
    ],
    "horizon": [
      "#465d70",
      "#334946"
    ]
  },
  "comerica": {
    "material": "earth",
    "seat": "#4d5b5f",
    "description": "좌측의 대형 전광판과 중견수 뒤의 수경 시설, 낮게 열린 디트로이트 도심 방향이 특징.",
    "bowl": [
      [
        -86,
        -49,
        3,
        17,
        5
      ],
      [
        -49,
        -24,
        2,
        12,
        4
      ],
      [
        -24,
        -12,
        1,
        10,
        4
      ],
      [
        -12,
        11,
        1,
        8,
        3
      ],
      [
        16,
        49,
        1,
        11,
        4
      ],
      [
        49,
        86,
        3,
        16,
        5
      ]
    ],
    "boards": [
      {
        "a0": -31,
        "w": 48,
        "h": 17,
        "y": 20,
        "o": 28,
        "title": "COMERICA PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "towers": [
      [
        -52,
        48,
        43
      ],
      [
        53,
        46,
        44
      ]
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": 6,
        "o": 114,
        "w": 185,
        "h": 61,
        "y": 0,
        "col": "#465563",
        "n": 12
      },
      {
        "type": "garden",
        "a": 0,
        "o": 16,
        "w": 37,
        "h": 8,
        "y": 0,
        "col": "#3f694f"
      },
      {
        "type": "fountain",
        "a": 0,
        "o": 12,
        "w": 31,
        "h": 7,
        "y": 0,
        "col": "#396f83",
        "n": 12
      },
      {
        "type": "brickline",
        "a": -9,
        "o": 29,
        "w": 34,
        "h": 7,
        "y": 0,
        "col": "#755443"
      }
    ]
  },
  "kauffman": {
    "material": "blue",
    "seat": "#3f6989",
    "description": "외야 양쪽의 분수와 가운데 왕관형 전광판. 밑이 트인 외야가 특징인 캔자스시티 구장.",
    "bowl": [
      [
        -86,
        -46,
        3,
        18,
        5
      ],
      [
        -46,
        -30,
        1,
        14,
        4
      ],
      [
        -30,
        -15,
        1,
        12,
        4
      ],
      [
        -14,
        -6,
        1,
        7,
        3
      ],
      [
        6,
        16,
        1,
        7,
        3
      ],
      [
        16,
        47,
        1,
        14,
        4
      ],
      [
        47,
        86,
        3,
        17,
        5
      ]
    ],
    "canopies": [
      [
        -84,
        -54,
        61,
        27,
        7
      ],
      [
        55,
        84,
        61,
        27,
        7
      ]
    ],
    "boards": [
      {
        "a0": 0,
        "w": 27,
        "h": 20,
        "y": 14,
        "o": 23,
        "title": "KAUFFMAN STADIUM",
        "kind": "video",
        "col": "#33556b",
        "post": 1
      }
    ],
    "towers": [
      [
        -57,
        41,
        40
      ],
      [
        54,
        40,
        41
      ]
    ],
    "landmarks": [
      {
        "type": "fountain",
        "a": -21,
        "o": 10,
        "w": 35,
        "h": 10,
        "y": 0,
        "col": "#35788f",
        "n": 14,
        "d": 12
      },
      {
        "type": "fountain",
        "a": 22,
        "o": 11,
        "w": 39,
        "h": 9,
        "y": 0,
        "col": "#35788f",
        "n": 14,
        "d": 12
      },
      {
        "type": "crown",
        "a": 0,
        "o": 22,
        "w": 25,
        "h": 8,
        "y": 35,
        "col": "#dcb85d"
      },
      {
        "type": "garden",
        "a": 0,
        "o": 7,
        "w": 24,
        "h": 8,
        "y": 0,
        "col": "#376e47"
      }
    ],
    "horizon": [
      "#586b81",
      "#364b58"
    ]
  },
  "target": {
    "material": "ivory",
    "seat": "#354b4d",
    "description": "우측의 담장 위 돌출 관람석과 밝은 석재 단, 외야 너머 도심이 보이는 타깃 필드.",
    "bowl": [
      [
        -86,
        -49,
        3,
        17,
        6
      ],
      [
        -49,
        -19,
        2,
        14,
        5
      ],
      [
        -19,
        -6,
        1,
        11,
        4
      ],
      [
        -6,
        15,
        1,
        10,
        5
      ],
      [
        17,
        38,
        2,
        9,
        6,
        "#61716f"
      ],
      [
        38,
        58,
        3,
        15,
        6
      ],
      [
        58,
        86,
        3,
        15,
        6
      ]
    ],
    "boards": [
      {
        "a0": -27,
        "w": 35,
        "h": 15,
        "y": 15,
        "o": 23,
        "title": "TARGET FIELD",
        "kind": "video",
        "post": 2
      },
      {
        "a0": 17,
        "w": 15,
        "h": 5,
        "y": 9,
        "o": 14,
        "title": "MINNEAPOLIS",
        "kind": "manual",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": 8,
        "o": 112,
        "w": 154,
        "h": 58,
        "y": 0,
        "col": "#606e75"
      },
      {
        "type": "brickline",
        "a": 27,
        "o": 10,
        "w": 31,
        "h": 8,
        "y": 0,
        "col": "#c0ae92",
        "d": 6
      },
      {
        "type": "plaza",
        "a": 29,
        "o": 9,
        "w": 29,
        "h": 2,
        "y": 9,
        "col": "#b7a48b",
        "title": "OVERHANG",
        "d": 8
      },
      {
        "type": "plaza",
        "a": 34,
        "o": 11,
        "w": 22,
        "h": 0,
        "y": 6,
        "col": "#78908f",
        "d": 12
      }
    ]
  },
  "angel": {
    "material": "earth",
    "seat": "#6c5253",
    "description": "좌중간의 바위와 물줄기, 그 뒤로 큰 외야 전광판이 서 있는 에인절 스타디움.",
    "bowl": [
      [
        -86,
        -53,
        3,
        18,
        5
      ],
      [
        -53,
        -30,
        2,
        14,
        5
      ],
      [
        -29,
        -12,
        1,
        9,
        4
      ],
      [
        -9,
        14,
        1,
        7,
        4
      ],
      [
        14,
        51,
        2,
        14,
        5
      ],
      [
        51,
        86,
        3,
        17,
        5
      ]
    ],
    "canopies": [
      [
        -86,
        -52,
        62,
        27
      ],
      [
        55,
        86,
        62,
        27
      ]
    ],
    "boards": [
      {
        "a0": -31,
        "w": 34,
        "h": 14,
        "y": 20,
        "o": 24,
        "title": "ANGEL STADIUM",
        "kind": "video",
        "post": 2
      },
      {
        "a0": 24,
        "w": 23,
        "h": 7,
        "y": 14,
        "o": 19,
        "title": "ANAHEIM",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "rocks",
        "a": -10,
        "o": 9,
        "w": 40,
        "h": 13,
        "y": 0,
        "col": "#76523b",
        "n": 10
      },
      {
        "type": "garden",
        "a": -6,
        "o": 25,
        "w": 42,
        "h": 5,
        "y": 0,
        "col": "#41664b"
      }
    ]
  },
  "sutter": {
    "material": "green",
    "seat": "#567358",
    "description": "높은 외야 스탠드 대신 잔디 언덕과 낮은 외야석이 보이는 웨스트 새크라멘토의 소규모 구장.",
    "bowl": [
      [
        -86,
        -46,
        2,
        13,
        5
      ],
      [
        -46,
        -28,
        1,
        9,
        4
      ],
      [
        -28,
        -13,
        1,
        6,
        3
      ],
      [
        -5,
        11,
        1,
        6,
        3
      ],
      [
        24,
        48,
        1,
        3,
        2
      ],
      [
        48,
        86,
        2,
        12,
        4.8
      ]
    ],
    "canopies": [
      [
        -83,
        -55,
        32,
        14,
        8
      ],
      [
        57,
        83,
        31,
        14,
        8
      ]
    ],
    "boards": [
      {
        "a0": -16,
        "w": 22,
        "h": 8,
        "y": 10,
        "o": 18,
        "title": "SUTTER HEALTH PARK",
        "kind": "video",
        "col": "#46594e",
        "post": 2
      }
    ],
    "towers": [
      [
        -53,
        33,
        34
      ],
      [
        51,
        34,
        34
      ]
    ],
    "landmarks": [
      {
        "type": "mounts",
        "a": -4,
        "o": 98,
        "w": 168,
        "h": 14,
        "y": 0,
        "col": "#779789"
      },
      {
        "type": "berm",
        "a": 34,
        "o": 10,
        "w": 31,
        "h": 5,
        "y": 0,
        "col": "#56784f",
        "title": "HOME RUN HILL",
        "d": 13
      },
      {
        "type": "town",
        "a": -15,
        "o": 64,
        "w": 63,
        "h": 9,
        "y": 0,
        "col": "#705e4b",
        "n": 7
      },
      {
        "type": "plaza",
        "a": 11,
        "o": 11,
        "w": 21,
        "h": 0,
        "y": 0,
        "col": "#557c56",
        "d": 7
      }
    ],
    "horizon": [
      "#70827a",
      "#44553f"
    ]
  },
  "tmobile": {
    "material": "steel",
    "seat": "#39595e",
    "description": "한 방향으로 지나는 개폐식 철골 지붕, 낮은 좌측 수동 전광판과 외야 불펜 관람 구역.",
    "roof": {
      "style": "linear-truss",
      "span": 115,
      "z0": -23,
      "z1": 171,
      "wall": 37,
      "peak": 57,
      "open": [
        0.4,
        0.8
      ],
      "col": "#718b91",
      "underside": "#233d46",
      "truss": "#b0bcbc",
      "openSides": true
    },
    "bowl": [
      [
        -86,
        -49,
        3,
        18,
        5
      ],
      [
        -49,
        -34,
        2,
        13,
        5
      ],
      [
        -34,
        -13,
        1,
        13,
        4
      ],
      [
        -13,
        12,
        1,
        9,
        4
      ],
      [
        12,
        39,
        2,
        13,
        4
      ],
      [
        40,
        86,
        3,
        17,
        5
      ]
    ],
    "boards": [
      {
        "a0": -35,
        "w": 24,
        "h": 5,
        "y": 7,
        "o": 10,
        "title": "MANUAL SCOREBOARD",
        "kind": "manual",
        "post": 2
      },
      {
        "a0": 11,
        "w": 45,
        "h": 14,
        "y": 22,
        "o": 34,
        "title": "T-MOBILE PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "tracks",
        "a": 17,
        "o": 48,
        "w": 127,
        "h": 26,
        "y": 15,
        "col": "#5d7278",
        "n": 18
      },
      {
        "type": "plaza",
        "a": -16,
        "o": 13,
        "w": 26,
        "h": 0,
        "y": 1,
        "col": "#496f65",
        "title": "THE PEN",
        "d": 11
      }
    ]
  },
  "globelife": {
    "material": "glass",
    "seat": "#496b88",
    "description": "길게 놓인 단일 가동 지붕, 반투명 패널과 높은 외야 창벽으로 들어오는 빛.",
    "roof": {
      "style": "single-span",
      "span": 137,
      "z0": -50,
      "z1": 182,
      "wall": 40,
      "peak": 65,
      "slope": -8,
      "col": "#b9c9cc",
      "underside": "#607589",
      "truss": "#e1e7e3",
      "lightSlots": [
        4,
        6,
        8
      ]
    },
    "bowl": [
      [
        -87,
        -51,
        3,
        18,
        6
      ],
      [
        -51,
        -31,
        2,
        14,
        5
      ],
      [
        -31,
        -9,
        1,
        14,
        5
      ],
      [
        -9,
        12,
        1,
        9,
        4
      ],
      [
        12,
        40,
        2,
        14,
        5
      ],
      [
        40,
        87,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": -24,
        "w": 45,
        "h": 16,
        "y": 21,
        "o": 28,
        "title": "GLOBE LIFE FIELD",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "windows",
        "a": 1,
        "o": 43,
        "w": 116,
        "h": 32,
        "y": 13,
        "col": "#6c8e95",
        "n": 18,
        "transparent": true
      },
      {
        "type": "frame",
        "a": 26,
        "o": 34,
        "w": 33,
        "h": 24,
        "y": 7,
        "col": "#668292",
        "n": 8
      },
      {
        "type": "plaza",
        "a": -4,
        "o": 16,
        "w": 24,
        "h": 0,
        "y": 2,
        "col": "#687875"
      }
    ]
  },
  "truist": {
    "material": "brick",
    "seat": "#4d565b",
    "description": "외야의 붉은 벽돌 단과 우측 개방부 너머 상업 지구가 보이는 트루이스트 파크.",
    "bowl": [
      [
        -85,
        -50,
        3,
        17,
        6
      ],
      [
        -50,
        -26,
        2,
        13,
        5
      ],
      [
        -26,
        -12,
        1,
        13,
        4
      ],
      [
        -12,
        10,
        1,
        12,
        5
      ],
      [
        11,
        32,
        2,
        11,
        5
      ],
      [
        32,
        49,
        1,
        11,
        4
      ],
      [
        49,
        85,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": -18,
        "w": 39,
        "h": 12,
        "y": 20,
        "o": 22,
        "title": "TRUIST PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "towers": [
      [
        -58,
        44,
        43
      ],
      [
        55,
        45,
        42
      ]
    ],
    "landmarks": [
      {
        "type": "town",
        "a": 23,
        "o": 52,
        "w": 76,
        "h": 19,
        "y": 0,
        "col": "#805f50",
        "n": 7
      },
      {
        "type": "brickline",
        "a": -33,
        "o": 28,
        "w": 31,
        "h": 13,
        "y": 0,
        "col": "#735045"
      },
      {
        "type": "garden",
        "a": 5,
        "o": 13,
        "w": 26,
        "h": 7,
        "y": 0,
        "col": "#3e6744"
      },
      {
        "type": "plaza",
        "a": 18,
        "o": 11,
        "w": 22,
        "h": 0,
        "y": 1,
        "col": "#8d7d67",
        "title": "CHOP HOUSE",
        "d": 7
      }
    ]
  },
  "loandepot": {
    "material": "glass",
    "seat": "#498497",
    "description": "좌익수 너머 도심이 보이는 여섯 장의 개폐식 유리벽과 밝은 판형 지붕.",
    "roof": {
      "style": "glass-gable",
      "span": 122,
      "z0": -30,
      "z1": 176,
      "wall": 38,
      "peak": 72,
      "open": [
        0.38,
        0.65
      ],
      "col": "#bcd3d4",
      "underside": "#416875",
      "truss": "#e3eee2",
      "lightSlots": [
        5,
        8
      ]
    },
    "bowl": [
      [
        -86,
        -51,
        3,
        16,
        5
      ],
      [
        -51,
        -31,
        1,
        13,
        4
      ],
      [
        -31,
        -10,
        1,
        11,
        4
      ],
      [
        -10,
        13,
        1,
        8,
        4
      ],
      [
        14,
        42,
        2,
        13,
        5
      ],
      [
        42,
        86,
        3,
        16,
        5
      ]
    ],
    "boards": [
      {
        "a0": 19,
        "w": 45,
        "h": 13,
        "y": 21,
        "o": 24,
        "title": "LOANDEPOT PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": -29,
        "o": 102,
        "w": 116,
        "h": 47,
        "y": 0,
        "col": "#687f84",
        "n": 12
      },
      {
        "type": "windows",
        "a": -26,
        "o": 38,
        "w": 96,
        "h": 31,
        "y": 9,
        "col": "#78a5a9",
        "n": 6,
        "transparent": true
      },
      {
        "type": "plaza",
        "a": -2,
        "o": 14,
        "w": 20,
        "h": 0,
        "y": 2,
        "col": "#627a80",
        "title": "CENTER FIELD",
        "d": 8
      }
    ]
  },
  "citi": {
    "material": "brick",
    "seat": "#405c57",
    "description": "외야 사과, 우중간의 셰이 브리지 보행로, 그리고 우익 관람석 돌출부가 따로 보이는 시티 필드.",
    "bowl": [
      [
        -84,
        -48,
        3,
        18,
        5
      ],
      [
        -48,
        -25,
        2,
        15,
        5
      ],
      [
        -25,
        -12,
        2,
        14,
        5
      ],
      [
        -12,
        12,
        1,
        7,
        4
      ],
      [
        12,
        36,
        2,
        13,
        5
      ],
      [
        36,
        53,
        3,
        14,
        5
      ],
      [
        53,
        86,
        3,
        17,
        5
      ]
    ],
    "boards": [
      {
        "a0": -15,
        "w": 45,
        "h": 15,
        "y": 21,
        "o": 30,
        "title": "CITI FIELD",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "apple",
        "a": 0,
        "o": 11,
        "w": 8,
        "h": 8,
        "y": 3,
        "col": "#bc3e3b",
        "title": "HOME RUN APPLE"
      },
      {
        "type": "brickline",
        "a": 35,
        "o": 31,
        "w": 49,
        "h": 14,
        "y": 3,
        "col": "#795448"
      },
      {
        "type": "arch",
        "a": -43,
        "o": 37,
        "w": 35,
        "h": 13,
        "y": 11,
        "col": "#ae8567",
        "n": 8
      },
      {
        "type": "walkbridge",
        "a": 23,
        "o": 16,
        "w": 27,
        "h": 5,
        "y": 5,
        "col": "#657a72",
        "title": "SHEA BRIDGE",
        "n": 12
      }
    ],
    "canopies": [
      [
        29,
        52,
        28,
        23,
        10,
        "#6e7368"
      ]
    ]
  },
  "citizens": {
    "material": "brick",
    "seat": "#587061",
    "description": "외야의 애슈번 앨리, 우중간 위의 자유의 종 장식과 열린 관람 공간.",
    "bowl": [
      [
        -86,
        -47,
        3,
        16,
        6
      ],
      [
        -47,
        -29,
        2,
        12,
        5
      ],
      [
        -29,
        -12,
        2,
        11,
        4
      ],
      [
        -12,
        9,
        1,
        8,
        4
      ],
      [
        10,
        32,
        1,
        11,
        5
      ],
      [
        33,
        52,
        2,
        12,
        5
      ],
      [
        52,
        86,
        3,
        16,
        6
      ]
    ],
    "boards": [
      {
        "a0": -29,
        "w": 43,
        "h": 14,
        "y": 20,
        "o": 24,
        "title": "CITIZENS BANK PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "bell",
        "a": 29,
        "o": 27,
        "w": 11,
        "h": 13,
        "y": 21,
        "col": "#a3d5ce",
        "title": "LIBERTY BELL"
      },
      {
        "type": "town",
        "a": 6,
        "o": 34,
        "w": 62,
        "h": 11,
        "y": 0,
        "col": "#9c6551",
        "n": 5
      },
      {
        "type": "plaza",
        "a": -2,
        "o": 14,
        "w": 31,
        "h": 0,
        "y": 1,
        "col": "#a17c60",
        "title": "ASHBURN ALLEY",
        "d": 8
      },
      {
        "type": "walkbridge",
        "a": 2,
        "o": 11,
        "w": 35,
        "h": 2.5,
        "y": 2.5,
        "col": "#797165",
        "title": "ASHBURN ALLEY",
        "n": 10
      }
    ]
  },
  "nationals": {
    "material": "ivory",
    "seat": "#4a646b",
    "description": "좌중간 외야 레드포치와 넓은 우중간 전광판, 석재와 유리의 차분한 외야 단.",
    "bowl": [
      [
        -86,
        -51,
        3,
        17,
        6
      ],
      [
        -51,
        -33,
        2,
        13,
        4
      ],
      [
        -32,
        -12,
        2,
        13,
        5
      ],
      [
        0,
        14,
        1,
        10,
        4
      ],
      [
        14,
        32,
        2,
        12,
        6
      ],
      [
        32,
        52,
        2,
        13,
        5
      ],
      [
        52,
        86,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": 15,
        "w": 46,
        "h": 15,
        "y": 17,
        "o": 29,
        "title": "NATIONALS PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "windows",
        "a": -25,
        "o": 31,
        "w": 29,
        "h": 13,
        "y": 4,
        "col": "#75949b",
        "n": 9
      },
      {
        "type": "skyline",
        "a": 14,
        "o": 95,
        "w": 143,
        "h": 28,
        "y": 0,
        "col": "#6d7d89",
        "n": 10
      },
      {
        "type": "plaza",
        "a": -15,
        "o": 12,
        "w": 27,
        "h": 0,
        "y": 8,
        "col": "#843a46",
        "title": "CENTER FIELD PLAZA",
        "d": 9
      }
    ]
  },
  "wrigley": {
    "material": "brick",
    "seat": "#4d6e50",
    "description": "담쟁이 벽, 중견수 뒤 수동 전광판과 길 건너 지붕 관람석.",
    "bowl": [
      [
        -86,
        -54,
        2,
        16,
        7
      ],
      [
        -54,
        -36,
        1,
        13,
        6
      ],
      [
        -36,
        -15,
        1,
        10,
        5
      ],
      [
        -15,
        7,
        1,
        8,
        4
      ],
      [
        7,
        34,
        1,
        10,
        5
      ],
      [
        34,
        54,
        1,
        13,
        5
      ],
      [
        54,
        86,
        2,
        16,
        7
      ]
    ],
    "boards": [
      {
        "a0": 0,
        "w": 25,
        "h": 13,
        "y": 9,
        "o": 19,
        "title": "WRIGLEY FIELD",
        "kind": "manual",
        "col": "#355743",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "town",
        "a": -28,
        "o": 34,
        "w": 53,
        "h": 15,
        "y": 0,
        "col": "#795a4b",
        "n": 6
      },
      {
        "type": "town",
        "a": 28,
        "o": 32,
        "w": 62,
        "h": 16,
        "y": 0,
        "col": "#8a6050",
        "n": 6
      },
      {
        "type": "plaza",
        "a": 32,
        "o": 37,
        "w": 34,
        "h": 0,
        "y": 16,
        "col": "#557160",
        "title": "ROOFTOPS",
        "d": 6
      },
      {
        "type": "plaza",
        "a": -27,
        "o": 41,
        "w": 31,
        "h": 0,
        "y": 16,
        "col": "#5a7863",
        "d": 5
      },
      {
        "type": "ivyfront",
        "a": -3,
        "o": 3,
        "w": 45,
        "h": 3,
        "y": 0,
        "col": "#487754"
      }
    ],
    "wall": [
      [
        "ivy",
        -45,
        45,
        "#39634a"
      ]
    ]
  },
  "greatamerican": {
    "material": "brick",
    "seat": "#864d54",
    "description": "우중간의 증기선 굴뚝 한 쌍과 외야 스탠드 틈 너머의 강 방향이 다른 신시내티 구장.",
    "bowl": [
      [
        -86,
        -51,
        3,
        17,
        6
      ],
      [
        -51,
        -31,
        2,
        14,
        5
      ],
      [
        -31,
        -10,
        1,
        12,
        4
      ],
      [
        -10,
        10,
        1,
        8,
        4
      ],
      [
        16,
        42,
        2,
        12,
        5
      ],
      [
        42,
        86,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": -25,
        "w": 39,
        "h": 13,
        "y": 18,
        "o": 29,
        "title": "GREAT AMERICAN BALL PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "towers": [
      [
        -59,
        41,
        49
      ],
      [
        59,
        43,
        49
      ]
    ],
    "landmarks": [
      {
        "type": "river",
        "a": 12,
        "o": 56,
        "w": 124,
        "h": 1,
        "y": 0.07,
        "col": "#5c8d9d"
      },
      {
        "type": "stacks",
        "a": 17,
        "o": 15,
        "w": 8,
        "h": 24,
        "y": 0,
        "col": "#a55b55",
        "title": "POWER STACKS"
      },
      {
        "type": "plaza",
        "a": 0,
        "o": 14,
        "w": 23,
        "h": 0,
        "y": 0,
        "col": "#987d73",
        "d": 10
      },
      {
        "type": "skyline",
        "a": 24,
        "o": 111,
        "w": 150,
        "h": 26,
        "y": 0,
        "col": "#687b84",
        "n": 12
      }
    ]
  },
  "americanfamily": {
    "material": "steel",
    "seat": "#4b6671",
    "description": "홈 뒤를 축으로 외야 쪽으로 펼쳐지는 부채꼴 지붕과 좌측 관람 시설.",
    "roof": {
      "style": "fan",
      "peak": 74,
      "wall": 34,
      "col": "#8ea3a6",
      "underside": "#47565b",
      "truss": "#cbd6ca"
    },
    "bowl": [
      [
        -86,
        -51,
        3,
        17,
        6
      ],
      [
        -51,
        -24,
        2,
        15,
        5
      ],
      [
        -24,
        -9,
        1,
        13,
        5
      ],
      [
        -9,
        14,
        1,
        9,
        4
      ],
      [
        14,
        39,
        2,
        12,
        5
      ],
      [
        39,
        86,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": 7,
        "w": 38,
        "h": 14,
        "y": 21,
        "o": 25,
        "title": "AMERICAN FAMILY FIELD",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "slide",
        "a": -33,
        "o": 16,
        "w": 9,
        "h": 15,
        "y": 6,
        "col": "#be9050",
        "title": "BERNIE’S CHALET"
      },
      {
        "type": "brickline",
        "a": -40,
        "o": 27,
        "w": 28,
        "h": 13,
        "y": 2,
        "col": "#7d6253",
        "d": 7
      },
      {
        "type": "windows",
        "a": 13,
        "o": 38,
        "w": 35,
        "h": 15,
        "y": 11,
        "col": "#58727c",
        "n": 8
      },
      {
        "type": "brickline",
        "a": -32,
        "o": 24,
        "w": 33,
        "h": 10,
        "y": 4,
        "col": "#916955",
        "title": "THE BARREL YARD",
        "d": 6
      }
    ]
  },
  "busch": {
    "material": "brick",
    "seat": "#745557",
    "description": "외야 관중석 사이로 세인트루이스의 게이트웨이 아치와 도심이 보이는 개방형 구장.",
    "bowl": [
      [
        -86,
        -50,
        3,
        16,
        6
      ],
      [
        -50,
        -27,
        2,
        13,
        5
      ],
      [
        -27,
        -12,
        1,
        10,
        5
      ],
      [
        -12,
        11,
        1,
        9,
        4
      ],
      [
        11,
        31,
        2,
        13,
        5
      ],
      [
        31,
        53,
        2,
        13,
        5
      ],
      [
        53,
        86,
        3,
        16,
        6
      ]
    ],
    "boards": [
      {
        "a0": -26,
        "w": 40,
        "h": 14,
        "y": 20,
        "o": 28,
        "title": "BUSCH STADIUM",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": -3,
        "o": 122,
        "w": 175,
        "h": 43,
        "y": 0,
        "col": "#576a75",
        "n": 13
      },
      {
        "type": "town",
        "a": 23,
        "o": 41,
        "w": 61,
        "h": 17,
        "y": 0,
        "col": "#916355",
        "n": 6
      },
      {
        "type": "skyarch",
        "a": 6,
        "o": 95,
        "w": 39,
        "h": 44,
        "y": 0,
        "col": "#bacacb"
      }
    ]
  },
  "chase": {
    "material": "red",
    "seat": "#637273",
    "description": "가로 레일을 타는 가동 지붕, 중앙의 높은 벽과 우중간 외야의 수영장.",
    "roof": {
      "style": "two-panel",
      "span": 129,
      "z0": -42,
      "z1": 174,
      "wall": 37,
      "peak": 68,
      "open": [
        0.46,
        0.82
      ],
      "col": "#8d9692",
      "underside": "#3b454d",
      "truss": "#b9c9c8"
    },
    "bowl": [
      [
        -85,
        -50,
        3,
        18,
        6
      ],
      [
        -50,
        -30,
        2,
        15,
        5
      ],
      [
        -30,
        -12,
        2,
        12,
        5
      ],
      [
        -12,
        4,
        1,
        9,
        4
      ],
      [
        5,
        21,
        1,
        8,
        4
      ],
      [
        26,
        49,
        2,
        12,
        5
      ],
      [
        49,
        85,
        3,
        17,
        6
      ]
    ],
    "boards": [
      {
        "a0": -4,
        "w": 48,
        "h": 15,
        "y": 20,
        "o": 29,
        "title": "CHASE FIELD",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "pool",
        "a": 27,
        "o": 7,
        "w": 22,
        "h": 0,
        "y": 2,
        "col": "#54b7c4",
        "title": "POOL PAVILION",
        "d": 13
      },
      {
        "type": "tracks",
        "a": 3,
        "o": 45,
        "w": 106,
        "h": 10,
        "y": 32,
        "col": "#63767a",
        "n": 11
      },
      {
        "type": "windows",
        "a": -31,
        "o": 34,
        "w": 41,
        "h": 22,
        "y": 8,
        "col": "#63858d",
        "n": 10
      }
    ]
  },
  "dodger": {
    "material": "blue",
    "seat": "#4c6f9c",
    "description": "울퉁불퉁한 차베스 라빈 능선 아래, 두 외야 파빌리온과 양쪽 육각 전광판이 마주 보는 다저 스타디움.",
    "bowl": [
      [
        -86,
        -52,
        3,
        18,
        6
      ],
      [
        -52,
        -30,
        1,
        13,
        6,
        "#758d8a"
      ],
      [
        -30,
        -10,
        1,
        13,
        6,
        "#75948b"
      ],
      [
        -6,
        6,
        1,
        7,
        3
      ],
      [
        10,
        33,
        1,
        13,
        6,
        "#8ea078"
      ],
      [
        33,
        52,
        1,
        13,
        6,
        "#799d88"
      ],
      [
        52,
        86,
        3,
        18,
        6
      ]
    ],
    "canopies": [
      [
        -51,
        -12,
        18,
        12,
        7,
        "#d9d6c4"
      ],
      [
        12,
        51,
        18,
        12,
        7,
        "#d9d6c4"
      ]
    ],
    "boards": [
      {
        "a0": -35,
        "w": 24,
        "h": 9,
        "y": 15,
        "o": 21,
        "title": "DODGER STADIUM",
        "kind": "video",
        "post": 2,
        "shape": "hex"
      },
      {
        "a0": 35,
        "w": 24,
        "h": 9,
        "y": 15,
        "o": 21,
        "title": "LOS ANGELES",
        "kind": "video",
        "post": 2,
        "shape": "hex"
      }
    ],
    "landmarks": [
      {
        "type": "mounts",
        "a": 0,
        "o": 98,
        "w": 210,
        "h": 29,
        "y": 0,
        "col": "#6b8190"
      },
      {
        "type": "garden",
        "a": 0,
        "o": 9,
        "w": 25,
        "h": 6,
        "y": 0,
        "col": "#517957"
      }
    ],
    "horizon": [
      "#799095",
      "#4b685f"
    ]
  }
});
