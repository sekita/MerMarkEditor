# 例2 — 形状・色・接続線ラベル

## hier-block（--direction LR --layout tight）

```heading2diagram -t hier-block --direction LR --layout tight
# サブ;会議の準備
## 議題の確定
## スタ;資料作成:#FAF
### 前回議事録
### 実績データ
### 提案書
## 六角;会場手配:#0FF
### |参加者確定|実線矢印;四右;日程調整
### |会場確定|実線矢印;備品確認
```

## hier-flow（--direction LR）

```heading2diagram -t hier-flow --direction LR
# サブ;会議の準備
## 議題の確定
## スタ;資料作成:#FAF
### 前回議事録
### 実績データ
### 提案書
## 六角;会場手配:#0FF
### |参加者確定|実線矢印;四右;日程調整
### |会場確定|実線矢印;備品確認
```

## hier-mindlabel（--direction LR）

```heading2diagram -t hier-mindlabel --direction LR
# サブ;会議の準備
## 議題の確定
## スタ;資料作成:#FAF
### 前回議事録
### 実績データ
### 提案書
## 六角;会場手配:#0FF
### |参加者確定|実線矢印;四右;日程調整
### |会場確定|実線矢印;備品確認
```

## struct-flow（--layout tight）

```heading2diagram -t struct-flow --layout tight
# サブ;会議の準備
## 議題の確定
## スタ;資料作成:#FAF
### 前回議事録
### 実績データ
### 提案書
## 六角;会場手配:#0FF
### |参加者確定|実線矢印;四右;日程調整
### |会場確定|実線矢印;備品確認
```
