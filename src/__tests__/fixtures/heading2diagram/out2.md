# 例2 — 形状・色・接続線ラベル

## hier-block（--direction LR --layout tight）

```mermaid
block
columns 4
space N1_1["議題の確定"] space:2
space:3 N1_2_1["前回議事録"]
N1[["会議の準備"]] N1_2(["資料作成"]) space N1_2_2["実績データ"]
space:3 N1_2_3["提案書"]
space N1_3{{"会場手配"}} space N1_3_1[/"日程調整"/]
space:3 N1_3_2["備品確認"]

N1 --- N1_1
N1 --- N1_2
N1 --- N1_3
N1_2 --- N1_2_1
N1_2 --- N1_2_2
N1_2 --- N1_2_3
N1_3 -- "参加者確定" ---> N1_3_1
N1_3 -- "会場確定" ---> N1_3_2

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```

## hier-flow（--direction LR）

```mermaid
---
config:
  flowchart:
    padding: 8
    nodeSpacing: 30
    rankSpacing: 30
    diagramPadding: 5
---
flowchart LR
N1[["会議の準備"]] --- N1_1["議題の確定"]
N1 --- N1_2(["資料作成"])
N1 --- N1_3{{"会場手配"}}
N1_2 --- N1_2_1["前回議事録"]
N1_2 --- N1_2_2["実績データ"]
N1_2 --- N1_2_3["提案書"]
N1_3 --> |"参加者確定"|N1_3_1[/"日程調整"/]
N1_3 --> |"会場確定"|N1_3_2["備品確認"]

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```

## hier-mindlabel（--direction LR）

```plantuml
@startmindmap
<style>
mindmapDiagram {
  node {
    RoundCorner 0
    Padding 3
    Margin 5
  }
  .N1_2Node {
    BackgroundColor #FAF
  }
  .N1_3Node {
    BackgroundColor #0FF
  }
}
</style>
left to right direction
* 会議の準備
** 議題の確定
** 資料作成 <<N1_2Node>>
*** 前回議事録
*** 実績データ
*** 提案書
** 会場手配 <<N1_3Node>>
***_ 参加者確定
**** 日程調整
***_ 会場確定
**** 備品確認
@endmindmap
```

## struct-flow（--layout tight）

```mermaid
block
columns 4
N1[["会議の準備"]] N1_1["議題の確定"] space:2
space N1_2(["資料作成"]) space N1_2_1["前回議事録"]
space:3 N1_2_2["実績データ"]
space:3 N1_2_3["提案書"]
space N1_3{{"会場手配"}} space N1_3_1[/"日程調整"/]
space:3 N1_3_2["備品確認"]

N1 --- N1_1
N1_1 --- N1_2
N1_2 --- N1_2_1
N1_2_1 --- N1_2_2
N1_2_2 --- N1_2_3
N1_2 --- N1_3
N1_3 -- "参加者確定" ---> N1_3_1
N1_3 -- "会場確定" ---> N1_3_2

style N1_2 fill:#FAF
style N1_3 fill:#0FF
```
