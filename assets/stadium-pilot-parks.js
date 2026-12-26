/* Original three-park pilot architecture. */
NineParkArchitecture.add({
  "camden": {
    "material": "brick",
    "seat": "#385248",
    "height": "open",
    "description": "우익 뒤 Eutaw Street와 길게 뻗은 붉은 벽돌 B&O 창고, 좌익 쪽 계단식 관중석.",
    "bowl": [
      [
        -86,
        -52,
        3,
        15,
        5
      ],
      [
        -52,
        -36,
        2,
        14,
        4.8
      ],
      [
        -36,
        -15,
        1,
        13,
        4
      ],
      [
        -15,
        7,
        1,
        9,
        4
      ],
      [
        7,
        26,
        2,
        13,
        5.2
      ],
      [
        26,
        49,
        1,
        10,
        4.4
      ],
      [
        52,
        86,
        3,
        16,
        5
      ]
    ],
    "canopies": [
      [
        -84,
        -53,
        51,
        25,
        7
      ],
      [
        57,
        85,
        49,
        25,
        6
      ]
    ],
    "boards": [
      {
        "a0": 0,
        "w": 43,
        "h": 14,
        "y": 19,
        "o": 31,
        "title": "ORIOLE PARK"
      }
    ],
    "towers": [
      [
        -55,
        38,
        38
      ],
      [
        50,
        41,
        41
      ]
    ],
    "landmarks": [
      {
        "type": "skyline",
        "a": -22,
        "o": 128,
        "w": 131,
        "h": 21,
        "y": 0,
        "col": "#5d6876",
        "n": 11
      },
      {
        "type": "warehouse",
        "a": 24,
        "o": 44,
        "w": 104,
        "h": 32,
        "y": 0,
        "col": "#8f5445",
        "title": "B&O WAREHOUSE",
        "d": 11,
        "n": 17
      },
      {
        "type": "plaza",
        "a": 29,
        "o": 11,
        "w": 46,
        "h": 0,
        "y": 0,
        "col": "#9d6151",
        "title": "EUTAW STREET",
        "d": 9
      },
      {
        "type": "brickline",
        "a": -43,
        "o": 37,
        "w": 26,
        "h": 10,
        "y": 0,
        "col": "#84594e"
      },
      {
        "type": "garden",
        "a": 5,
        "o": 11,
        "w": 23,
        "h": 6,
        "y": 0
      },
      {
        "type": "brickline",
        "a": 30,
        "o": 58.5,
        "w": 48,
        "h": 2.9,
        "y": 32,
        "col": "#885541",
        "d": 6,
        "n": 10
      }
    ],
    "horizon": [
      "#405363",
      "#293e3b"
    ]
  },
  "pnc": {
    "material": "ivory",
    "seat": "#4c665b",
    "description": "낮은 외야석 너머 강과 노란 로베르토 클레멘테 다리, 좌중간 깊은 구석과 우측 높은 벽.",
    "bowl": [
      [
        -85,
        -49,
        2,
        17,
        6
      ],
      [
        -49,
        -27,
        2,
        12,
        5
      ],
      [
        -27,
        -9,
        1,
        10,
        5
      ],
      [
        -9,
        14,
        1,
        8,
        3
      ],
      [
        14,
        47,
        1,
        10,
        4
      ],
      [
        47,
        86,
        2,
        16,
        6
      ]
    ],
    "boards": [
      {
        "a0": -33,
        "w": 33,
        "h": 14,
        "y": 18,
        "o": 22,
        "title": "PNC PARK",
        "kind": "video",
        "post": 2
      }
    ],
    "landmarks": [
      {
        "type": "river",
        "a": 11,
        "o": 72,
        "w": 181,
        "h": 1,
        "y": 0.07,
        "col": "#4c8192"
      },
      {
        "type": "skyline",
        "a": 13,
        "o": 130,
        "w": 200,
        "h": 47,
        "y": 0,
        "col": "#687e8b",
        "n": 14
      },
      {
        "type": "bridge",
        "a": 10,
        "o": 46,
        "w": 94,
        "h": 24,
        "y": 2,
        "col": "#d3ae52",
        "title": "ROBERTO CLEMENTE BRIDGE",
        "n": 16
      },
      {
        "type": "brickline",
        "a": -36,
        "o": 26,
        "w": 31,
        "h": 11,
        "y": 0,
        "col": "#ac9679"
      },
      {
        "type": "plaza",
        "a": 20,
        "o": 11,
        "w": 27,
        "h": 0,
        "y": 1,
        "col": "#5b8990",
        "d": 10
      }
    ],
    "horizon": [
      "#597184",
      "#304c48"
    ]
  },
  "escon": {
    "material": "glass",
    "seat": "#526f7c",
    "description": "박공형 개폐 지붕과 외야 유리창 너머 산 전망, 전망을 사이에 둔 양쪽 대형 전광판과 좌익 타워 11.",
    "roof": {
      "style": "glass-gable",
      "z0": -40,
      "z1": 181,
      "span": 140,
      "peak": 79,
      "wall": 34,
      "col": "#b5c7c6",
      "underside": "#40515b",
      "truss": "#dbddc7",
      "lightSlots": [
        4,
        5
      ],
      "openSides": true
    },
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
        -30,
        2,
        14,
        5
      ],
      [
        -30,
        -14,
        2,
        11,
        5
      ],
      [
        -13,
        12,
        1,
        7,
        4
      ],
      [
        14,
        30,
        1,
        13,
        5
      ],
      [
        30,
        50,
        2,
        14,
        5
      ],
      [
        50,
        86,
        3,
        16,
        6
      ]
    ],
    "boards": [
      {
        "a0": -25,
        "w": 42,
        "h": 10,
        "y": 18,
        "o": 26,
        "title": "ES CON FIELD"
      },
      {
        "a0": 25,
        "w": 42,
        "h": 10,
        "y": 18,
        "o": 26,
        "title": "HOKKAIDO"
      }
    ],
    "landmarks": [
      {
        "type": "mounts",
        "a": 0,
        "o": 106,
        "w": 147,
        "h": 26,
        "y": 5,
        "col": "#6d8790"
      },
      {
        "type": "frame",
        "a": 0,
        "o": 43,
        "w": 99,
        "h": 38,
        "y": 9,
        "col": "#8faeae",
        "n": 14,
        "transparent": true
      },
      {
        "type": "hotel",
        "a": -39,
        "o": 31,
        "w": 27,
        "h": 23,
        "y": 1,
        "col": "#9c654e",
        "title": "TOWER 11",
        "d": 8
      },
      {
        "type": "plaza",
        "a": 2,
        "o": 11,
        "w": 27,
        "h": 1,
        "y": 3,
        "col": "#867458",
        "title": "SORATOSHIBA",
        "d": 10
      }
    ],
    "horizon": [
      "#4b6168",
      "#334e4d"
    ]
  }
});
