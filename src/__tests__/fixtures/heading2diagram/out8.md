# 例8 — 放射状の図（star）

## star（既定の設定）

```mermaid
block
columns 3
space N1_1["議題の確定"] space
N1_5("備品確認") space N1_2["資料作成"]
space:3
space N1(("会議の準備")) space
space:3
N1_4["日程調整"] space N1_3[["会場手配"]]

N1 --- N1_1
N1 -- "前回議事録" ---> N1_2
N1 -- "参加者確定" ---> N1_3
N1 -- "会場確定" -.-> N1_4
N1 --- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```

## star（--degree 30 --line dotted）

```mermaid
block
columns 4
N1_5("備品確認") space N1_1["議題の確定"] space
space N1(("会議の準備")) space N1_2["資料作成"]
space:4
N1_4["日程調整"] space:3
space N1_3[["会場手配"]] space:2

N1 -.- N1_1
N1 -- "前回議事録" ---> N1_2
N1 -- "参加者確定" ---> N1_3
N1 -- "会場確定" -.-> N1_4
N1 -.- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```

## star（--layout spacyXY）

```mermaid
block
columns 5
space:2 N1_1["議題の確定"] space:2
space:5
N1_5("備品確認") space:3 N1_2["資料作成"]
space:5
space:5
space:2 N1(("会議の準備")) space:2
space:5
space:5
N1_4["日程調整"] space:3 N1_3[["会場手配"]]

N1 --- N1_1
N1 -- "前回議事録" ---> N1_2
N1 -- "参加者確定" ---> N1_3
N1 -- "会場確定" -.-> N1_4
N1 --- N1_5

style N1 fill:#ffd
style N1_3 fill:#0FF
```
