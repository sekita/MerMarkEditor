# 例8 — 放射状の図（star）

## star（既定の設定）

```heading2diagram -t star
# 円形;会議の準備:#ffd
## 議題の確定
## |前回議事録|実線矢印;資料作成
## |参加者確定|実線矢印;サブ;会場手配:#0FF
## |会場確定|点線矢印;日程調整
## 角丸;備品確認
```

## star（--degree 30 --line dotted）

```heading2diagram -t star --degree 30 --line dotted
# 円形;会議の準備:#ffd
## 議題の確定
## |前回議事録|実線矢印;資料作成
## |参加者確定|実線矢印;サブ;会場手配:#0FF
## |会場確定|点線矢印;日程調整
## 角丸;備品確認
```

## star（--layout spacyXY）

```heading2diagram -t star --layout spacyXY
# 円形;会議の準備:#ffd
## 議題の確定
## |前回議事録|実線矢印;資料作成
## |参加者確定|実線矢印;サブ;会場手配:#0FF
## |会場確定|点線矢印;日程調整
## 角丸;備品確認
```
