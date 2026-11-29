# 例10 — 逆矢印・双方向矢印

## hier-block

```mermaid
block
columns 5
space:2 N1["会議の準備"] space:2
space:5
N1_1["議題の確定"] N1_2["資料作成"] N1_3["会場手配"] N1_4["日程調整"] N1_5["備品確認"]

N1 ---> N1_1
N1 <--- N1_2
N1 <---> N1_3
N1 <-.-> N1_4
N1 <===> N1_5
```

## star

```mermaid
block
columns 14
space:5 N1_1["議題の確定"]:4 space:5
space:14
space:14
N1_5["備品確認"]:4 space:6 N1_2["資料作成"]:4
space:5 N1["会議の準備"]:4 space:5
space:14
space:14
space:2 N1_4["日程調整"]:4 space:2 N1_3["会場手配"]:4 space:2

N1 ---> N1_1
N1 <--- N1_2
N1 <---> N1_3
N1 <-.-> N1_4
N1 <===> N1_5
```
