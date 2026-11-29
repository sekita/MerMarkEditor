# 例1 — 基本的な階層

`-t` に図種を複数並べると、1つのブロックから複数の図を生成する。

## hier-block・hier-flow・hier-mind（既定の設定）

```heading2diagram -t hier-block hier-flow hier-mind
# 会議の準備
## 議題の確定
## 資料作成
### 前回議事録
### 実績データ
### 提案書
## 会場手配
### 日程調整
### 備品確認
```

## struct-flow（--layout tight）

```heading2diagram -t struct-flow --layout tight
# 会議の準備
## 議題の確定
## 資料作成
### 前回議事録
### 実績データ
### 提案書
## 会場手配
### 日程調整
### 備品確認
```
