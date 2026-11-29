# 例9 — 家系図（genogram）

```mermaid
block
columns 6
N1["亡祖父"] M1((" ")) N1s[/"祖母"\] space:3
space:6
N1_1["父"] M1_1((" ")) N1_1s[/"母"\] N1_2[/"叔母"\] M1_2(("//")) N1_2s["　"]
space:6
space N1_1_1[["本人＊"]] N1_1_2[/"妹"\] space N1_2_1(("　")) space

N1 --- M1
M1 --- N1s
M1 --- N1_1
N1_1 --- M1_1
M1_1 --- N1_1s
M1 --- N1_2
N1_2 --- M1_2
M1_2 --- N1_2s
M1_1 --- N1_1_1
M1_1 --- N1_1_2
M1_2 --- N1_2_1

style N1 fill:#000,color:#fff
style M1 fill:#000
style M1_1 fill:#000
style N1_1_1 fill:#ff0,stroke-width:3px
style M1_2 fill:#fff
```
