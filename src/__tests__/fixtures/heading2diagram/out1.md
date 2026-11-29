# 例1 — 基本的な階層

`-t` に図種を複数並べると、1つのブロックから複数の図を生成する。

## hier-block・hier-flow・hier-mind（既定の設定）

```mermaid
block
columns 6
space:2 N1["会議の準備"] space:3
space:6
N1_1["議題の確定"] space N1_2["資料作成"] space N1_3["会場手配"] space
space:6
space N1_2_1["前回議事録"] N1_2_2["実績データ"] N1_2_3["提案書"] N1_3_1["日程調整"] N1_3_2["備品確認"]

N1 --- N1_1
N1 --- N1_2
N1 --- N1_3
N1_2 --- N1_2_1
N1_2 --- N1_2_2
N1_2 --- N1_2_3
N1_3 --- N1_3_1
N1_3 --- N1_3_2
```

```mermaid
---
config:
  flowchart:
    padding: 8
    nodeSpacing: 30
    rankSpacing: 30
    diagramPadding: 5
---
flowchart TB
N1["会議の準備"] --- N1_1["議題の確定"]
N1 --- N1_2["資料作成"]
N1 --- N1_3["会場手配"]
N1_2 --- N1_2_1["前回議事録"]
N1_2 --- N1_2_2["実績データ"]
N1_2 --- N1_2_3["提案書"]
N1_3 --- N1_3_1["日程調整"]
N1_3 --- N1_3_2["備品確認"]
```

```plantuml
@startmindmap
<style>
mindmapDiagram {
  node {
    RoundCorner 0
    Padding 3
    Margin 5
  }
}
</style>
top to bottom direction
* 会議の準備
** 議題の確定
** 資料作成
*** 前回議事録
*** 実績データ
*** 提案書
** 会場手配
*** 日程調整
*** 備品確認
@endmindmap
```

## struct-flow（--layout tight）

```mermaid
block
columns 3
N1["会議の準備"] N1_1["議題の確定"] space
space N1_2["資料作成"] N1_2_1["前回議事録"]
space:2 N1_2_2["実績データ"]
space:2 N1_2_3["提案書"]
space N1_3["会場手配"] N1_3_1["日程調整"]
space:2 N1_3_2["備品確認"]

N1 --- N1_1
N1_1 --- N1_2
N1_2 --- N1_2_1
N1_2_1 --- N1_2_2
N1_2_2 --- N1_2_3
N1_2 --- N1_3
N1_3 --- N1_3_1
N1_3_1 --- N1_3_2
```
