# 結合レポート (01_join.py)

結合キー: effect の (event, pattern_key) → common.py::spec_table と同じ規則で merged.csv の行 → (org, event, year, pattern_name) → pattern_features.csv。

| method | 効果数 | 特徴量あり(status=ok) | missing | 予選通算(multi) | merged に対応なし |
|---|---|---|---|---|---|
| crossed_condition(modelA) | 623 | 177 | 32 | 0 | 414 |
| within_event_bowler_FE | 116 | 107 | 9 | 0 | 0 |
| within_event_field_avg | 116 | 107 | 9 | 0 | 0 |

## 大会内（選手単位 FE）で特徴量が付いたもの

| 系統 | 大会 | パターン | プログラム（クラスター） |
|---|---|---|---|
| JG | 10 | 36 | 20 |
| JPBA全日本 | 16 | 52 | 10 |
| PBA WSOB | 2 | 7 | 7 |
| USO | 4 | 12 | 8 |
| 計 | 32 | 107 | 45 |

特徴量付きパターンが 2 本以上ある大会：32（パターン 107）

### 複数の大会で使われたプログラム（同一 program_hash）

| program | 使用回数 |
|---|---|
| JPBA Mシリーズ ロング | 9 |
| JPBA Nシリーズ ショート | 9 |
| JPBA Mシリーズ ミディアム | 9 |
| JPBA全日本パターン 55ft | 4 |
| JPBA全日本パターン 47ft | 4 |
| JPBA全日本パターン 30ft | 4 |
| JPBA全日本パターン 38ft | 4 |
| JPBA Nシリーズ ミディアム | 3 |
| 2024 Junior Gold Qualifying (U12 B-G & U15 B-G) | 3 |
| 2025 Junior Gold - Qualifying #2 (U12BG U15G U18G) | 3 |
| 2024 Junior Gold Qualifying (U12 B-G & U15 B-G) | 3 |
| 2022 U.S. Open #2 | 3 |
| JPBA Nシリーズ ロング | 3 |
| JPBA Mシリーズ ショート | 3 |
| 2025 Junior Gold - Qualifying #1 (U12BG U15G U18G) | 3 |
| 2025 Junior Gold - Qualifying #3 (U12BG U15G U18G) | 3 |
| 2025 Junior Gold - Qualifying #4 (U12BG U15G U18G) | 3 |
| 2025 Junior Gold - Qualifying #3 (U15B U18B) | 2 |
| 2025 Junior Gold - Qualifying #4 (U15B U18B) | 2 |
| 2025 Junior Gold - Qualifying #2 (U15B U18B) | 2 |
| 2023 U.S. Open Pattern #2 | 2 |
| 2025 Junior Gold - Qualifying #1 (U15B U18B) | 2 |
| 2023 U.S. Open Pattern #1 | 2 |

### 大会内で特徴量が付かなかったもの

| event | block | 状態 |
|---|---|---|
| PBA_WSOB_2021 | Chameleon | missing |
| PBA_WSOB_2021 | Cheetah | missing |
| PBA_WSOB_2021 | Scorpion | missing |
| PBA_WSOB_2022 | Cheetah | missing |
| PBA_WSOB_2022 | Scorpion | missing |
| PBA_WSOB_2022 | Shark | missing |
| PBA_WSOB_2023 | Cheetah | missing |
| PBA_WSOB_2023 | Scorpion | missing |
| PBA_WSOB_2023 | Shark | missing |

program_hash の不一致（同一 spec key に異なる ok プログラム）: 0 件
